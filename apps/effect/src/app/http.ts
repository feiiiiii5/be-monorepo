import { Layer } from "effect";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";

import { OPENAPI_PATH, REFERENCE_PATH } from "#features/discovery/api.ts";
import { Health } from "#features/health/service.ts";

import { Api } from "./api.ts";
import type { Overrides } from "./chain.ts";
import { chain } from "./chain.ts";
import { discoveryHandlers } from "./discovery.ts";
import { healthHandlers } from "./health.ts";
import { mcpHealth } from "./mcp.ts";

export const appWith = (overrides: Overrides, health = Health.layer) =>
  Layer.mergeAll(
    HttpApiBuilder.layer(Api, { openapiPath: OPENAPI_PATH }).pipe(
      Layer.provide([healthHandlers, discoveryHandlers])
    ),
    HttpApiScalar.layer(Api, { path: REFERENCE_PATH }),
    mcpHealth,
    chain(overrides)
  ).pipe(Layer.provide(health));

export const app = appWith({});
