import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { ConfigProvider, Duration, Effect, Layer } from "effect";
import { McpProtocol } from "effect/ai";
import { HttpBody, HttpClient, HttpRouter } from "effect/http";

import { app } from "#app/http.ts";
import { MCP_PATH } from "#app/paths.ts";
import { LIVE_PATH } from "#features/health/api.ts";
import { MCP_MAX_BODY } from "#server/mcp-body-limit.ts";
import { NOT_FOUND_MESSAGE } from "#server/not-found.ts";

const ALLOWED_ORIGIN = "https://effect.be-monorepo.localhost";

const configProvider = ConfigProvider.layer(
  ConfigProvider.fromEnvRecord({ APP_URL: `${ALLOWED_ORIGIN}/` })
);

const served = HttpRouter.serve(app.pipe(Layer.provide(configProvider)), {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

const OK = { checks: [], status: "ok" };

layer(served, { timeout: Duration.seconds(30) })(
  "the composed app over a node server",
  (it) => {
    it.effect("serves the liveness probe", () =>
      Effect.gen(function* live() {
        const response = yield* HttpClient.get(LIVE_PATH);
        const body = yield* response.json;

        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(body, OK);
      })
    );

    it.effect("reads the language from the query", () =>
      Effect.gen(function* query() {
        const response = yield* HttpClient.get(`${LIVE_PATH}?lang=id`);

        assert.strictEqual(response.status, 200);
        assert.include(response.headers["set-cookie"] ?? "", "language=id");
      })
    );

    it.effect("reads the language from the cookie, over the header", () =>
      Effect.gen(function* cookie() {
        const response = yield* HttpClient.get(LIVE_PATH, {
          headers: { "accept-language": "en", cookie: "language=id" },
        });

        assert.strictEqual(response.status, 200);
        assert.include(response.headers["set-cookie"] ?? "", "language=id");
      })
    );

    it.effect("keeps an inbound request id", () =>
      Effect.gen(function* requestId() {
        const id = "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9";

        const response = yield* HttpClient.get(LIVE_PATH, {
          headers: { "x-request-id": id },
        });

        assert.strictEqual(response.headers["x-request-id"], id);
      })
    );

    it.effect("rejects a cross-site form post, and only a cross-site one", () =>
      Effect.gen(function* csrf() {
        const form = {
          body: HttpBody.urlParams({ lang: "id" }),
          headers: { origin: "https://evil.example" },
        };

        const rejected = yield* HttpClient.post(LIVE_PATH, {
          ...form,
          headers: { ...form.headers, "sec-fetch-site": "cross-site" },
        });

        const rejectedText = yield* rejected.text;

        assert.strictEqual(rejected.status, 403);
        assert.strictEqual(rejectedText, "Forbidden");

        const allowed = yield* HttpClient.post(LIVE_PATH, {
          ...form,
          headers: { ...form.headers, "sec-fetch-site": "same-origin" },
        });

        assert.notStrictEqual(allowed.status, 403);
      })
    );

    it.effect(
      "allows MCP protocol headers on the Node preflight only for the MCP path",
      () =>
        Effect.gen(function* preflight() {
          const headers = {
            "access-control-request-headers":
              "mcp-method, mcp-name, mcp-protocol-version",
            "access-control-request-method": "POST",
            origin: ALLOWED_ORIGIN,
          };

          const mcp = yield* HttpClient.options(`${MCP_PATH}/?source=browser`, {
            headers,
          });

          const probe = yield* HttpClient.options(LIVE_PATH, { headers });

          assert.strictEqual(
            mcp.headers["access-control-allow-origin"],
            ALLOWED_ORIGIN
          );
          assert.match(
            mcp.headers["access-control-allow-headers"] ?? "",
            /mcp-method/iu
          );
          assert.notMatch(
            probe.headers["access-control-allow-headers"] ?? "",
            /mcp-method/iu
          );
        })
    );

    it.effect("applies the MCP request body limit on Node", () =>
      Effect.gen(function* boundedBody() {
        const version = McpProtocol.v2026_07_28.protocolVersion;

        const discovery = JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "server/discover",
          params: {
            _meta: {
              "io.modelcontextprotocol/protocolVersion": version,
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        });

        const send = (body: string) =>
          HttpClient.post(MCP_PATH, {
            body: HttpBody.text(body, "application/json"),
            headers: {
              accept: "application/json, text/event-stream",
              "mcp-method": "server/discover",
              "mcp-protocol-version": version,
              origin: ALLOWED_ORIGIN,
            },
          });

        const atLimit = discovery.padEnd(Number(MCP_MAX_BODY));
        const accepted = yield* send(atLimit);
        const refused = yield* send(`${atLimit} `);

        assert.strictEqual(accepted.status, 200);
        assert.strictEqual(refused.status, 413);
        assert.isUndefined(refused.headers["mcp-session-id"]);
      })
    );

    it.effect("answers an unknown path with a 404", () =>
      Effect.gen(function* missing() {
        const response = yield* HttpClient.get("/nothing-here");
        const body = (yield* response.json) as { message: string };

        assert.strictEqual(response.status, 404);
        assert.strictEqual(body.message, NOT_FOUND_MESSAGE);
      })
    );
  }
);
