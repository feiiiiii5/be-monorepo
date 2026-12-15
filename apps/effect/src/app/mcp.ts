import { Context, Effect, Layer, Schema, String } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import type { HttpApiEndpoint } from "effect/http-api";
import { OpenApi } from "effect/http-api";

import { HEALTH_OPERATIONS, HealthApiGroup } from "#features/health/api.ts";
import { Health } from "#features/health/service.ts";
import { ALLOWED_ORIGIN } from "#server/origin.ts";

import { MCP_PATH } from "./paths.ts";

const probeTool = <
  const Name extends string,
  Success extends Schema.Top,
  Failure extends Schema.Top = never,
>(operation: {
  readonly endpoint: Pick<HttpApiEndpoint.Top, "annotations"> & {
    readonly identifier: Name;
  };
  readonly response: { readonly success: Success; readonly error?: Failure };
}) =>
  Tool.make(
    `${HealthApiGroup.identifier}${String.capitalize(operation.endpoint.identifier)}`,
    {
      description: Context.getOrUndefined(
        operation.endpoint.annotations,
        OpenApi.Description
      ),
      success: operation.response.success,
      failure: operation.response.error ?? Schema.Never,
    }
  )
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.Idempotent, true)
    .annotate(Tool.OpenWorld, false);

const { endpoints } = HealthApiGroup;

const startup = probeTool(HEALTH_OPERATIONS.startup);
const live = probeTool(HEALTH_OPERATIONS.live);
const ready = probeTool(HEALTH_OPERATIONS.ready);
const healthTools = Toolkit.make(startup, live, ready);

const registrations = McpServer.toolkit(healthTools).pipe(
  Layer.provide(
    healthTools.toLayer(
      Effect.map(Health, (handlers) => ({
        [startup.name]: handlers[endpoints.startup.identifier],
        [live.name]: handlers[endpoints.live.identifier],
        [ready.name]: handlers[endpoints.ready.identifier],
      }))
    )
  )
);

export const mcpHealth = Layer.unwrap(
  Effect.map(ALLOWED_ORIGIN, (origin) =>
    McpServer.layerHttpRequestScoped({
      name: "Effect health probes",
      version: "1.0.0",
      path: MCP_PATH,
      protocols: [McpProtocol.v2026_07_28],
      allowedOrigins: [origin],
      registrations,
    })
  )
);
