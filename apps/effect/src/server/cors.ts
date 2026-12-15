import { Effect, Layer } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http";

import { ALLOWED_ORIGIN } from "./origin.ts";
import { pathOf } from "./probes.ts";

export const cors = (mcpPath: string) =>
  Layer.unwrap(
    Effect.map(ALLOWED_ORIGIN, (origin) => {
      const defaults = {
        allowedHeaders: ["Content-Type", "Authorization"],
        allowedMethods: ["GET", "POST", "OPTIONS"],
        allowedOrigins: [origin],
        credentials: true,
        exposedHeaders: ["Content-Length"],
      };

      const http = HttpMiddleware.cors(defaults);

      const mcp = HttpMiddleware.cors({
        ...defaults,
        allowedHeaders: [
          ...defaults.allowedHeaders,
          "MCP-Protocol-Version",
          "Mcp-Session-Id",
        ],
        allowedMethods: [...defaults.allowedMethods, "DELETE"],
        exposedHeaders: [...defaults.exposedHeaders, "Mcp-Session-Id"],
      });

      return HttpRouter.middleware(
        (effect) =>
          Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
            pathOf(request.url) === mcpPath ? mcp(effect) : http(effect)
          ),
        { global: true }
      );
    })
  );
