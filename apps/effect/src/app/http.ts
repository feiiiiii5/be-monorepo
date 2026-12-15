import { Layer } from "effect";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";

import { OPENAPI_PATH, REFERENCE_PATH } from "#features/discovery/api.ts";
import { Health } from "#features/health/service.ts";

import { Api } from "./api.ts";
import type { Overrides } from "./chain.ts";
import { chain } from "./chain.ts";
import { discoveryHandlers } from "./discovery.ts";
import { healthHandlers } from "./health.ts";

export const appWith = (overrides: Overrides) =>
  Layer.mergeAll(
    HttpApiBuilder.layer(Api, { openapiPath: OPENAPI_PATH }).pipe(
      Layer.provide([
        healthHandlers.pipe(Layer.provide(Health.layer)),
        discoveryHandlers,
      ])
    ),
    HttpApiScalar.layer(Api, { path: REFERENCE_PATH }),
    chain(overrides)
  );

export const app = appWith({});
