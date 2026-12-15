import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { HealthReport, Unhealthy } from "./schema.ts";

export const PREFIX = "/health";

interface Probe<Segment extends `/${string}` = `/${string}`> {
  readonly segment: Segment;
  readonly path: `${typeof PREFIX}${Segment}`;
  readonly traced: boolean;
}

const probe = <const Segment extends `/${string}`>(
  segment: Segment,
  traced: boolean
): Probe<Segment> => ({
  path: `${PREFIX}${segment}`,
  segment,
  traced,
});

export const PROBES = {
  startup: probe("/startup", false),
  live: probe("/live", false),
  ready: probe("/ready", true),
} as const;

export const STARTUP_PATH = PROBES.startup.path;
export const LIVE_PATH = PROBES.live.path;
export const READY_PATH = PROBES.ready.path;

export const HEALTH_REPORT_RESPONSE = { success: HealthReport };

export const READINESS_RESPONSE = {
  ...HEALTH_REPORT_RESPONSE,
  error: Unhealthy,
};

export class HealthApiGroup extends HttpApiGroup.make("health")
  .add(
    HttpApiEndpoint.get(
      "startup",
      PROBES.startup.segment,
      HEALTH_REPORT_RESPONSE
    ).annotateMerge(
      OpenApi.annotations({
        description: "Tells if the process has finished booting.",
        summary: "Startup probe",
      })
    )
  )
  .add(
    HttpApiEndpoint.get(
      "live",
      PROBES.live.segment,
      HEALTH_REPORT_RESPONSE
    ).annotateMerge(
      OpenApi.annotations({
        description:
          "Tells if the process is not wedged. A failure means: restart the process.",
        summary: "Liveness probe",
      })
    )
  )
  .add(
    HttpApiEndpoint.get(
      "ready",
      PROBES.ready.segment,
      READINESS_RESPONSE
    ).annotateMerge(
      OpenApi.annotations({
        description:
          "Tells if the process can serve traffic, with the checks behind the answer. A 503 means: stop routing to the process.",
        summary: "Readiness probe",
      })
    )
  )
  .prefix(PREFIX) {}
