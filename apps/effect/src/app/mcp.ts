import { Context, Effect, Layer, Schema, String } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import type { HttpApiEndpoint } from "effect/http-api";
import { OpenApi } from "effect/http-api";

import {
  HEALTH_REPORT_RESPONSE,
  HealthApiGroup,
  READINESS_RESPONSE,
} from "#features/health/api.ts";
import { Health } from "#features/health/service.ts";
import { ALLOWED_ORIGIN } from "#server/origin.ts";

import { MCP_PATH } from "./paths.ts";

const probeTool = <
  const Name extends string,
  Failure extends Schema.Constraint,
>(
  endpoint: Pick<HttpApiEndpoint.Top, "annotations"> & {
    readonly identifier: Name;
  },
  failure: Failure
) =>
  Tool.make(
    `${HealthApiGroup.identifier}${String.capitalize(endpoint.identifier)}`,
    {
      description: Context.getOrUndefined(
        endpoint.annotations,
        OpenApi.Description
      ),
      success: HEALTH_REPORT_RESPONSE.success,
      failure,
    }
  )
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.Idempotent, true)
    .annotate(Tool.OpenWorld, false);

const { endpoints } = HealthApiGroup;

const healthTools = Toolkit.make(
  probeTool(endpoints.startup, Schema.Never),
  probeTool(endpoints.live, Schema.Never),
  probeTool(endpoints.ready, READINESS_RESPONSE.error)
);

const registrations = McpServer.toolkit(healthTools).pipe(
  Layer.provide(
    healthTools.toLayer(
      Effect.map(Health, (health) => ({
        healthStartup: health.startup,
        healthLive: health.live,
        healthReady: health.ready,
      }))
    )
  )
);

export const mcpHealth = Layer.unwrap(
  Effect.map(ALLOWED_ORIGIN, (origin) =>
    McpServer.layerHttp({
      name: "Effect health probes",
      version: "1.0.0",
      path: MCP_PATH,
      allowSessionTermination: true,
      protocols: [McpProtocol.v2025_06_18],
      allowedOrigins: [origin],
      registrations,
    })
  )
);
