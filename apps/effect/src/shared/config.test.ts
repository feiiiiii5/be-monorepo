import { inspect } from "node:util";

import { assert, describe, it } from "@effect/vitest";
import { Cause, ConfigProvider, Effect, Exit, Option, Redacted } from "effect";

import {
  MAX_IN_FLIGHT_PROBES,
  MAX_IN_FLIGHT_REQUESTS,
  OTEL_EXPORTER_OTLP_ENDPOINT,
  OTEL_EXPORTER_OTLP_HEADERS,
  readAll,
  SECURITY_CONTACT,
} from "./config.ts";
import { toHeaderRecord } from "./otlp-headers.ts";

const withEnv =
  (env: Record<string, string>) =>
  <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.provide(
      effect,
      ConfigProvider.layer(ConfigProvider.fromEnvRecord(env))
    );

const failureMessages = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit)
    ? exit.cause.reasons
        .filter(Cause.isFailReason)
        .map(({ error }) => String(error))
    : [];

describe(readAll, () => {
  it.effect("reports both wrong variables in one run", () =>
    Effect.gen(function* twoWrong() {
      const exit = yield* Effect.exit(
        readAll({
          OTEL_EXPORTER_OTLP_ENDPOINT,
          OTEL_EXPORTER_OTLP_HEADERS,
        }).pipe(
          withEnv({
            OTEL_EXPORTER_OTLP_ENDPOINT: "not a url",
            OTEL_EXPORTER_OTLP_HEADERS: "Authorization",
          })
        )
      );

      const messages = failureMessages(exit);

      assert.lengthOf(messages, 2);
      assert.isTrue(
        messages.some((message) =>
          message.includes("OTEL_EXPORTER_OTLP_ENDPOINT")
        )
      );
      assert.isTrue(
        messages.some((message) =>
          message.includes("OTEL_EXPORTER_OTLP_HEADERS")
        )
      );
    })
  );

  it.effect("reports both wrong capacities in one run", () =>
    Effect.gen(function* twoCapacities() {
      const exit = yield* Effect.exit(
        readAll({ MAX_IN_FLIGHT_PROBES, MAX_IN_FLIGHT_REQUESTS }).pipe(
          withEnv({ MAX_IN_FLIGHT_PROBES: "0", MAX_IN_FLIGHT_REQUESTS: "-1" })
        )
      );

      assert.lengthOf(failureMessages(exit), 2);
    })
  );

  it.effect("reads every value when all are valid", () =>
    Effect.gen(function* allValid() {
      const values = yield* readAll({
        MAX_IN_FLIGHT_PROBES,
        MAX_IN_FLIGHT_REQUESTS,
      }).pipe(withEnv({ MAX_IN_FLIGHT_PROBES: "4" }));

      assert.deepStrictEqual(values, {
        MAX_IN_FLIGHT_PROBES: 4,
        MAX_IN_FLIGHT_REQUESTS: 256,
      });
    })
  );
});

describe("the OTLP headers config", () => {
  it.effect("should send no headers when the value is not set", () =>
    Effect.gen(function* notSet() {
      const { headers } = yield* readAll({
        headers: OTEL_EXPORTER_OTLP_HEADERS,
      }).pipe(withEnv({}));

      assert.deepStrictEqual(toHeaderRecord(Redacted.value(headers)), {});
    })
  );

  it.effect("should never show the ingest key when the value is printed", () =>
    Effect.gen(function* hidden() {
      const { headers } = yield* readAll({
        headers: OTEL_EXPORTER_OTLP_HEADERS,
      }).pipe(
        withEnv({ OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Bearer%20abc123" })
      );

      assert.notInclude(inspect(headers), "abc123");
      assert.notInclude(JSON.stringify(headers), "abc123");
    })
  );
});

describe("the security contact config", () => {
  it.effect("should be absent when no contact is set", () =>
    Effect.gen(function* notSet() {
      const { security } = yield* readSecurity({ SECURITY_CONTACT: "" });

      assert.isTrue(Option.isNone(security));
    })
  );

  it.effect("should name SECURITY_EXPIRES when a contact has no expiry", () =>
    Effect.gen(function* noExpiry() {
      const exit = yield* Effect.exit(
        readSecurity({ SECURITY_CONTACT: "mailto:security@example.com" })
      );

      assert.include(failureMessages(exit).join("\n"), "SECURITY_EXPIRES");
    })
  );

  it.effect.each([
    { SECURITY_CONTACT: "security@example.com" },
    { SECURITY_CONTACT: "http://example.com/report" },
    { SECURITY_CONTACT: "mailto:a@example.com\nContact: mailto:b@example.com" },
    { SECURITY_EXPIRES: "soon" },
    { SECURITY_POLICY: "http://example.com/policy" },
  ])("should refuse %j", (wrong) =>
    Effect.gen(function* refused() {
      const exit = yield* Effect.exit(
        readSecurity({
          SECURITY_CONTACT: "mailto:security@example.com",
          SECURITY_EXPIRES: "2027-06-30T00:00:00Z",
          ...wrong,
        })
      );

      assert.lengthOf(failureMessages(exit), 1);
    })
  );
});

const readSecurity = (env: Record<string, string>) =>
  readAll({ security: SECURITY_CONTACT }).pipe(withEnv(env));
