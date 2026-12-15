import { Layer } from "effect";
import type { Config } from "effect";
import { SecureRandom } from "effect/crypto";
import type { HttpRouter } from "effect/http";

import { admission } from "#server/admission.ts";
import { cors } from "#server/cors.ts";
import { csrf } from "#server/csrf.ts";
import { onError } from "#server/error.ts";
import { language } from "#server/language.ts";
import { links } from "#server/links.ts";
import { mcpBodyLimit } from "#server/mcp-body-limit.ts";
import { metrics } from "#server/metrics.ts";
import { notFound } from "#server/not-found.ts";
import { requestId } from "#server/request-id.ts";
import { matchStaticRoute } from "#server/route-match.ts";
import { secureHeaders } from "#server/secure-headers.ts";
import { timeout } from "#server/timeout.ts";
import { timing } from "#server/timing.ts";

import { DISCOVERY_LINKS } from "./discovery.ts";
import { MCP_PATH } from "./paths.ts";
import { isProbePath, quietProbes, wideEvents } from "./probes.ts";

type MiddlewareLayer = Layer.Layer<
  never,
  Config.ConfigError,
  HttpRouter.HttpRouter
>;

const matchesMcp = matchStaticRoute(MCP_PATH);

export const CHAIN = [
  { layer: wideEvents, name: "wideEvents" },
  {
    layer: Layer.provide(requestId, SecureRandom.layerWebCrypto),
    name: "requestId",
  },
  { layer: metrics, name: "metrics" },
  { layer: quietProbes, name: "quietProbes" },
  { layer: secureHeaders, name: "secureHeaders" },
  { layer: links(DISCOVERY_LINKS), name: "links" },
  { layer: cors(matchesMcp), name: "cors" },
  { layer: admission(isProbePath), name: "admission" },
  { layer: timing, name: "timing" },
  { layer: timeout, name: "timeout" },
  { layer: language, name: "language" },
  { layer: csrf, name: "csrf" },
  { layer: mcpBodyLimit(matchesMcp), name: "mcpBodyLimit" },
  { layer: onError, name: "onError" },
  { layer: notFound, name: "notFound" },
] as const satisfies readonly {
  readonly layer: MiddlewareLayer;
  readonly name: string;
}[];

type Middleware = (typeof CHAIN)[number];

export type Overrides = Partial<Record<Middleware["name"], MiddlewareLayer>>;

export const chain = (overrides: Overrides): MiddlewareLayer => {
  const layerOf = (entry: Middleware): MiddlewareLayer =>
    overrides[entry.name] ?? entry.layer;

  const [outermost, ...rest] = CHAIN;

  return rest.reduce<MiddlewareLayer>(
    (composed, entry) => Layer.flatMap(composed, () => layerOf(entry)),
    layerOf(outermost)
  );
};
