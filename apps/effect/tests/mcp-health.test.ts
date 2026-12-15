import { afterAll, assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Context, Effect, Layer, String } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { OpenApi } from "effect/http-api";

import { app, appWith } from "#app/http.ts";
import { MCP_PATH } from "#app/paths.ts";
import { HealthApiGroup, PROBES } from "#features/health/api.ts";
import { Health } from "#features/health/service.ts";

const ORIGIN = "https://effect.be-monorepo.localhost";
const PROTOCOL_VERSION = "2025-06-18";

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

const initialize = async (handle: Handle, origin?: string) =>
  post(handle, origin, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "health-test", version: "1.0.0" },
    },
  });

const connect = async (handle: Handle) => {
  const response = await initialize(handle, ORIGIN);

  assert.strictEqual(response.status, 200);

  await response.text();

  const headers = new Headers({ "mcp-protocol-version": PROTOCOL_VERSION });
  const session = response.headers.get("mcp-session-id");

  if (session !== null) {
    headers.set("mcp-session-id", session);
  }

  const ready = await post(
    handle,
    ORIGIN,
    { jsonrpc: "2.0", method: "notifications/initialized" },
    headers
  );

  assert.strictEqual(ready.status, 202);

  let id = 1;

  return async <A>(method: string, params: JsonRpcParam): Promise<A> => {
    id += 1;

    const result = await post(
      handle,
      ORIGIN,
      { jsonrpc: "2.0", id, method, params },
      headers
    );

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

  it("should initialize through the app and its middleware", async () => {
    const response = await initialize(defaultApp.handler, ORIGIN);

    assert.strictEqual(response.status, 200);
    assert.isNotNull(response.headers.get("x-request-id"));
    assert.isNotNull(response.headers.get("link"));
    assert.include(await response.text(), "protocolVersion");
  });

  it("should refuse an Origin other than the configured app Origin", async () => {
    const response = await initialize(
      defaultApp.handler,
      "https://other.example"
    );

    assert.strictEqual(response.status, 403);
  });

  it("should expose the MCP session ID to a browser at the app origin", async () => {
    const response = await initialize(defaultApp.handler, ORIGIN);

    assert.strictEqual(
      response.headers.get("access-control-allow-origin"),
      ORIGIN
    );
    assert.match(
      response.headers.get("access-control-expose-headers") ?? "",
      /mcp-session-id/iu
    );
    assert.isNotNull(response.headers.get("mcp-session-id"));

    await response.text();
  });

  it("should allow MCP request headers in the browser preflight", async () => {
    const response = await defaultApp.handler(
      new Request(`${ORIGIN}${MCP_PATH}`, {
        method: "OPTIONS",
        headers: {
          "access-control-request-headers":
            "content-type, mcp-session-id, mcp-protocol-version",
          "access-control-request-method": "DELETE",
          origin: ORIGIN,
        },
      })
    );

    const allowed = response.headers.get("access-control-allow-headers") ?? "";

    assert.strictEqual(
      response.headers.get("access-control-allow-origin"),
      ORIGIN
    );
    assert.match(allowed, /mcp-session-id/iu);
    assert.match(allowed, /mcp-protocol-version/iu);
    assert.match(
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

  it("should let the client release its own MCP session", async () => {
    const started = await initialize(defaultApp.handler, ORIGIN);
    const session = started.headers.get("mcp-session-id");

    assert.isNotNull(session);

    await started.text();

    const ended = await defaultApp.handler(
      new Request(`${ORIGIN}${MCP_PATH}`, {
        method: "DELETE",
        headers: {
          "mcp-protocol-version": PROTOCOL_VERSION,
          "mcp-session-id": session ?? "",
          origin: ORIGIN,
        },
      })
    );

    assert.strictEqual(ended.status, 204);
  });

  it("should release the session of a native MCP client", async () => {
    const started = await initialize(defaultApp.handler);
    const session = started.headers.get("mcp-session-id");

    assert.isNotNull(session);

    await started.text();

    const ended = await defaultApp.handler(
      new Request(`${ORIGIN}${MCP_PATH}`, {
        method: "DELETE",
        headers: {
          "mcp-protocol-version": PROTOCOL_VERSION,
          "mcp-session-id": session ?? "",
        },
      })
    );

    assert.strictEqual(ended.status, 204);
  });

  it("should apply MCP policy to the trailing-slash endpoint", async () => {
    const endpoint = new URL(`${MCP_PATH}/`, ORIGIN);

    const preflight = await defaultApp.handler(
      new Request(endpoint, {
        method: "OPTIONS",
        headers: {
          "access-control-request-headers": "mcp-protocol-version",
          "access-control-request-method": "DELETE",
          origin: ORIGIN,
        },
      })
    );

    assert.match(
      preflight.headers.get("access-control-allow-headers") ?? "",
      /mcp-protocol-version/iu
    );

    const started = await initialize(defaultApp.handler);
    const session = started.headers.get("mcp-session-id");

    assert.isNotNull(session);

    await started.text();

    const ended = await defaultApp.handler(
      new Request(endpoint, {
        method: "DELETE",
        headers: {
          "mcp-protocol-version": PROTOCOL_VERSION,
          "mcp-session-id": session ?? "",
        },
      })
    );

    assert.strictEqual(ended.status, 204);
  });

  it("should list one read-only tool for each health operation", async () => {
    const call = await connect(defaultApp.handler);
    const { tools } = await call<ListResult>("tools/list", {});

    const expected = Object.values(HealthApiGroup.endpoints).map(
      (operation) => ({
        description: Context.getOrUndefined(
          operation.annotations,
          OpenApi.Description
        ),
        name: `health${String.capitalize(operation.identifier)}`,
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

  it.each(Object.entries(PROBES))(
    "should return the same Health Report over HTTP and MCP for %s",
    async (name, probe) => {
      const call = await connect(defaultApp.handler);

      const response = await defaultApp.handler(
        new Request(`${ORIGIN}${probe.path}`)
      );

      const tool = `health${String.capitalize(name)}`;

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
    const call = await connect(failingApp.handler);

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
      JSON.parse(result.content[0]?.text ?? "null"),
      await response.json()
    );
    assert.notInclude(JSON.stringify(result), "private cause");
  });
});
