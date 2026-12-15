import { Effect } from "effect";
import { HttpApiBuilder, HttpApiSchema, OpenApi } from "effect/http-api";

import {
  API_CATALOG_PATH,
  LLMS_PATH,
  OPENAPI_PATH,
  REFERENCE_PATH,
} from "#features/discovery/api.ts";
import {
  apiCatalog,
  DISCOVERY_CACHE_CONTROL,
  linkHeader,
  llmsTxt,
  robotsTxt,
} from "#features/discovery/documents.ts";
import { PREFIX, PROBES } from "#features/health/api.ts";
import { APP_URL } from "#shared/config.ts";

import { Api } from "./api.ts";
import { MCP_PATH } from "./paths.ts";

export const DISCOVERY_LINKS = linkHeader({
  catalog: API_CATALOG_PATH,
  guide: LLMS_PATH,
  openapi: OPENAPI_PATH,
  reference: REFERENCE_PATH,
});

const DOCS = [
  {
    description: "The read-only Health Probe tools over MCP HTTP.",
    path: MCP_PATH,
    title: "MCP health probes",
  },
  {
    description: "The OpenAPI 3.1 document of this API, as JSON.",
    path: OPENAPI_PATH,
    title: "OpenAPI document",
  },
  {
    description: "The Scalar reference page of this API, as HTML.",
    path: REFERENCE_PATH,
    title: "API reference",
  },
  {
    description: "The RFC 9727 API catalog of this API, as a linkset.",
    path: API_CATALOG_PATH,
    title: "API catalog",
  },
] as const;

const cached = <A>(body: A) =>
  HttpApiSchema.withHeaders({
    body,
    headers: { "cache-control": DISCOVERY_CACHE_CONTROL },
  });

export const discoveryHandlers = HttpApiBuilder.group(
  Api,
  "discovery",
  Effect.fn(function* makeDiscoveryHandlers(handlers) {
    const base = yield* APP_URL;

    const guide = cached(llmsTxt(OpenApi.fromApi(Api), base, DOCS));

    const robots = cached(
      robotsTxt({ disallow: [`${PREFIX}/`], guide: LLMS_PATH })
    );

    const catalog = cached(
      apiCatalog(base, {
        guide: LLMS_PATH,
        openapi: OPENAPI_PATH,
        reference: REFERENCE_PATH,
        status: PROBES.ready.path,
      })
    );

    return handlers.handleAll({
      apiCatalog: () => Effect.succeed(catalog),
      llms: () => Effect.succeed(guide),
      robots: () => Effect.succeed(robots),
    });
  })
);
