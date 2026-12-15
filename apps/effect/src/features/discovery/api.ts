import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";

import { NoSecurityContact } from "./schema.ts";

export const LLMS_PATH = "/llms.txt";
export const ROBOTS_PATH = "/robots.txt";
export const API_CATALOG_PATH = "/.well-known/api-catalog";
export const SECURITY_TXT_PATH = "/.well-known/security.txt";
export const OPENAPI_PATH = "/openapi";
export const REFERENCE_PATH = "/openapi/docs";

export const MARKDOWN = "text/markdown";

export const LINKSET =
  'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';

const CacheHeaders = { "cache-control": Schema.String };

const Markdown = HttpApiSchema.WithHeaders(
  Schema.String.pipe(HttpApiSchema.asText({ contentType: MARKDOWN })),
  CacheHeaders
);

const PlainText = HttpApiSchema.WithHeaders(
  Schema.String.pipe(HttpApiSchema.asText()),
  CacheHeaders
);

const SecurityTxt = HttpApiSchema.WithHeaders(
  Schema.String.pipe(
    HttpApiSchema.asText({ contentType: "text/plain; charset=utf-8" })
  ),
  CacheHeaders
);

const Link = Schema.Struct({
  href: Schema.String,
  type: Schema.String,
});

const LinkContext = Schema.Struct({
  anchor: Schema.String,
  describedby: Schema.Array(Link),
  "service-desc": Schema.Array(Link),
  "service-doc": Schema.Array(Link),
  status: Schema.Array(Link),
});

const LinksetSchema = Schema.Struct({
  linkset: Schema.Array(LinkContext),
}).annotate({
  description: "The API catalog of this service, as an RFC 9727 linkset",
  identifier: "Linkset",
});

export interface Linkset extends Schema.Schema.Type<typeof LinksetSchema> {}

const LinksetJson = HttpApiSchema.WithHeaders(
  LinksetSchema.pipe(HttpApiSchema.asJson({ contentType: LINKSET })),
  CacheHeaders
);

export class DiscoveryApiGroup extends HttpApiGroup.make("discovery")
  .add(
    HttpApiEndpoint.get("llms", LLMS_PATH, { success: Markdown }).annotateMerge(
      OpenApi.annotations({
        description:
          "The guide for agents: this API, its operations and the next actions, as Markdown (llmstxt.org).",
        summary: "Agent guide",
      })
    )
  )
  .add(
    HttpApiEndpoint.get("robots", ROBOTS_PATH, {
      success: PlainText,
    }).annotateMerge(
      OpenApi.annotations({
        description:
          "The crawl rules and the Content Signals (search, ai-input, ai-train) of this API.",
        summary: "Crawl rules",
      })
    )
  )
  .add(
    HttpApiEndpoint.get("apiCatalog", API_CATALOG_PATH, {
      success: LinksetJson,
    }).annotateMerge(
      OpenApi.annotations({
        description:
          "The links to the OpenAPI document, the reference page, the agent guide and the status of this API (RFC 9727).",
        summary: "API catalog",
      })
    )
  )
  .add(
    HttpApiEndpoint.get("securityTxt", SECURITY_TXT_PATH, {
      error: NoSecurityContact,
      success: SecurityTxt,
    }).annotateMerge(
      OpenApi.annotations({
        description:
          "Tells where to report a vulnerability in this service (RFC 9116). A 404 means: the operator published no contact.",
        summary: "Security contact",
      })
    )
  ) {}
