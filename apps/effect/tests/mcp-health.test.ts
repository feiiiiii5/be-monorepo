import { afterAll, assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Context, Effect, Layer } from "effect";
import { McpProtocol } from "effect/ai";
import { HttpRouter, HttpServer } from "effect/http";
import { OpenApi } from "effect/http-api";

import { app, appWith } from "#app/http.ts";
import { MCP_PATH } from "#app/paths.ts";
import { HealthApiGroup, PROBES } from "#features/health/api.ts";
import { Health } from "#features/health/service.ts";

const ORIGIN = "https://effect.be-monorepo.localhost";
const PROTOCOL_VERSION = McpProtocol.v2026_07_28.protocolVersion;

const TOOL_NAMES = {
  startup: "healthStartup",
  live: "healthLive",
  ready: "healthReady",
} as const;

interface ListResult {
  readonly tools: readonly {
    readonly name: string;
    readonly description: string;
    readonly annotations: object;
    readonly outputSchema: { readonly required: readonly string[] };
  }[];
}

interface CallResult {
  readonly isError: boolean;
  readonly structuredContent?: unknown;
  readonly content: readonly { readonly text: string }[];
}

const localApp = (layer: typeof app) =>
  HttpRouter.toWebHandler(
    layer.pipe(
      Layer.provide([
        HttpServer.layerServices,
        ConfigProvider.layer(
          ConfigProvider.fromEnvRecord({ APP_URL: `${ORIGIN}/` })
        ),
      ])
    ),
    { disableLogger: true }
  );

type Handle = ReturnType<typeof localApp>["handler"];

type JsonRpcParam = Readonly<Record<string, unknown>>;

interface ClientMessage {
  readonly jsonrpc: "2.0";
  readonly id?: number;
  readonly method: string;
  readonly params?: JsonRpcParam;
}

const post = async (
  handle: Handle,
  origin: string | undefined,
  message: ClientMessage,
  extra: HeadersInit = {}
) => {
  const headers = new Headers(extra);

  headers.set("accept", "application/json, text/event-stream");
  headers.set("content-type", "application/json");

  if (origin !== undefined) {
    headers.set("origin", origin);
  }

  return handle(
    new Request(`${ORIGIN}${MCP_PATH}`, {
      method: "POST",
      headers,
      body: JSON.stringify(message),
    })
  );
};

const modernPost = async (
  handle: Handle,
  origin: string | undefined,
  id: number,
  method: string,
  params: JsonRpcParam & { readonly name?: string }
) => {
  const headers = new Headers({
    "mcp-method": method,
    "mcp-protocol-version": PROTOCOL_VERSION,
  });

  if (params.name !== undefined) {
    headers.set("mcp-name", params.name);
  }

  return post(
    handle,
    origin,
    {
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
    headers
  );
};

const connect = (handle: Handle) => {
  let id = 0;

  return async <A>(
    method: string,
    params: JsonRpcParam & { readonly name?: string }
  ): Promise<A> => {
    id += 1;
    const result = await modernPost(handle, ORIGIN, id, method, params);

    assert.strictEqual(result.status, 200);

    const text = await result.text();
    const data = text.split("\n").find((line) => line.startsWith("data:"));

    const reply = JSON.parse(data === undefined ? text : data.slice(5)) as {
      readonly id: number;
      readonly result?: A;
      readonly error?: unknown;
    };

    assert.strictEqual(reply.id, id);
    assert.isUndefined(reply.error);
    assert.isDefined(reply.result);

    return reply.result;
  };
};

const defaultApp = localApp(app);

const failingApp = localApp(
  appWith(
    {},
    Layer.succeed(
      Health,
      Health.make([
        { name: "database", verify: Effect.fail(new Error("private cause")) },
      ])
    )
  )
);

describe("health probes over MCP", () => {
  afterAll(async () => {
    await Promise.all([defaultApp.dispose(), failingApp.dispose()]);
  });

  it("should discover the read-only surface without a session", async () => {
    const response = await modernPost(
      defaultApp.handler,
      ORIGIN,
      1,
      "server/discover",
      {}
    );

    assert.strictEqual(response.status, 200);
    assert.isNull(response.headers.get("mcp-session-id"));
    assert.isNotNull(response.headers.get("x-request-id"));
    assert.isNotNull(response.headers.get("link"));
    assert.include(await response.text(), "supportedVersions");
  });

  it("should return 400 when the MCP request body was already consumed", async () => {
    const request = new Request(`${ORIGIN}${MCP_PATH}`, {
      body: "{}",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-method": "server/discover",
        "mcp-protocol-version": PROTOCOL_VERSION,
        origin: ORIGIN,
      },
      method: "POST",
    });

    await request.arrayBuffer();
    const response = await defaultApp.handler(request);

    assert.strictEqual(response.status, 400);
  });

  it("should refuse an Origin other than the Allowed Origin", async () => {
    const response = await modernPost(
      defaultApp.handler,
      "https://other.example",
      1,
      "server/discover",
      {}
    );

    assert.strictEqual(response.status, 403);
  });

  it("should allow MCP request headers in the browser preflight", async () => {
    const response = await defaultApp.handler(
      new Request(`${ORIGIN}${MCP_PATH}`, {
        method: "OPTIONS",
        headers: {
          "access-control-request-headers":
            "content-type, mcp-method, mcp-name, mcp-protocol-version",
          "access-control-request-method": "POST",
          origin: ORIGIN,
        },
      })
    );

    const allowed = response.headers.get("access-control-allow-headers") ?? "";

    assert.strictEqual(
      response.headers.get("access-control-allow-origin"),
      ORIGIN
    );
    assert.match(allowed, /mcp-method/iu);
    assert.match(allowed, /mcp-name/iu);
    assert.notMatch(allowed, /mcp-session-id/iu);
    assert.match(allowed, /mcp-protocol-version/iu);
    assert.notMatch(
      response.headers.get("access-control-allow-methods") ?? "",
      /delete/iu
    );
  });

  it("should preserve CORS for the original HTTP probes", async () => {
    const response = await defaultApp.handler(
      new Request(`${ORIGIN}${PROBES.live.path}`, {
        method: "OPTIONS",
        headers: {
          "access-control-request-method": "GET",
          origin: ORIGIN,
        },
      })
    );

    assert.strictEqual(
      response.headers.get("access-control-allow-origin"),
      ORIGIN
    );
    assert.deepStrictEqual(
      response.headers.get("access-control-allow-methods")?.split(/,\s*/u),
      ["GET", "POST", "OPTIONS"]
    );
    assert.deepStrictEqual(
      response.headers.get("access-control-allow-headers")?.split(/,\s*/u),
      ["Content-Type", "Authorization"]
    );
  });

  it("should not expose a session termination method", async () => {
    const response = await defaultApp.handler(
      new Request(`${ORIGIN}${MCP_PATH}`, {
        method: "DELETE",
        headers: { origin: ORIGIN },
      })
    );

    assert.strictEqual(response.status, 405);
    assert.strictEqual(response.headers.get("allow"), "POST");
  });

  it("should list one read-only tool for each health operation", async () => {
    const call = connect(defaultApp.handler);
    const { tools } = await call<ListResult>("tools/list", {});

    const expected = Object.values(HealthApiGroup.endpoints).map(
      (operation) => ({
        description:
          Context.getOrUndefined(operation.annotations, OpenApi.Description) ??
          "",
        name: TOOL_NAMES[operation.identifier],
      })
    );

    assert.sameDeepMembers(
      tools.map(({ description, name }) => ({ description, name })),
      expected
    );

    for (const tool of tools) {
      assert.isNotEmpty(tool.description);

      assert.deepInclude(tool.annotations, {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });

      assert.include(tool.outputSchema.required, "checks");
      assert.include(tool.outputSchema.required, "status");
    }
  });

  it.each(["startup", "live", "ready"] as const)(
    "should return the same Health Report over HTTP and MCP for %s",
    async (name) => {
      const probe = PROBES[name];
      const call = connect(defaultApp.handler);

      const response = await defaultApp.handler(
        new Request(`${ORIGIN}${probe.path}`)
      );

      const tool = TOOL_NAMES[name];

      const result = await call<CallResult>("tools/call", {
        name: tool,
        arguments: {},
      });

      assert.strictEqual(response.status, 200);
      assert.isFalse(result.isError);
      assert.deepStrictEqual(result.structuredContent, await response.json());
    }
  );

  it("should return the encoded Unhealthy report without its cause", async () => {
    const call = connect(failingApp.handler);

    const response = await failingApp.handler(
      new Request(`${ORIGIN}${PROBES.ready.path}`)
    );

    const result = await call<CallResult>("tools/call", {
      name: "healthReady",
      arguments: {},
    });

    assert.strictEqual(response.status, 503);
    assert.isTrue(result.isError);
    assert.deepStrictEqual(
      result.structuredContent ?? JSON.parse(result.content[0]?.text ?? "null"),
      await response.json()
    );
    assert.notInclude(JSON.stringify(result), "private cause");
  });
});
