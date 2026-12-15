import { ByteSize, Effect, Predicate } from "effect";
import {
  HttpIncomingMessage,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import type { RouteMatch } from "./route-match.ts";

export const MCP_MAX_BODY = ByteSize.kibibytes(16);

export const mcpBodyLimit = (matchesMcp: RouteMatch) =>
  HttpRouter.middleware(
    (httpEffect) =>
      Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
        request.method === "POST" && matchesMcp(request.method, request.url)
          ? Effect.matchEffect(
              Effect.provideService(
                request.arrayBuffer,
                HttpIncomingMessage.MaxBodySize,
                MCP_MAX_BODY
              ),
              {
                onFailure: (error) =>
                  Effect.succeed(
                    HttpServerResponse.empty({
                      status:
                        Predicate.isTagged(error.reason, "RequestParseError") &&
                        error.reason.reason === "BodyTooLarge"
                          ? 413
                          : 400,
                    })
                  ),
                onSuccess: () => httpEffect,
              }
            )
          : httpEffect
      ),
    { global: true }
  );
