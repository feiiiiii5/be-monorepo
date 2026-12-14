import { readFileSync } from "node:fs";
import path from "node:path";

import { assert, describe, it } from "@effect/vitest";
import { Arbitrary, Cause, Duration, Effect, Fiber, Schema } from "effect";
import { HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { conform } from "everystate";
import type { ConformResult, Observation } from "everystate";

import type { BreakerPolicy, Ticket } from "./breaker.ts";
import {
  BREAKER_POLICY,
  BreakerState,
  CLOSED,
  CircuitOpen,
  admit,
  makeBreaker,
  settle,
  statusAt,
} from "./breaker.ts";
import { toErrorResponse } from "./error.ts";
import { OUTBOUND_TIMEOUT, OutcomeUnknown } from "./timeout.ts";

const POLICY: BreakerPolicy = { cooldownMillis: 30_000, threshold: 3 };

const HALF_OPEN = BreakerState.HalfOpen({ since: 0 });

const failTimes = (
  times: number,
  now: number,
  from: BreakerState = CLOSED
): BreakerState =>
  Array.from({ length: times }).reduce<BreakerState>(
    (state) => settle(state, "call", "fault", now, POLICY),
    from
  );

const OPEN_AT_ZERO = failTimes(POLICY.threshold, 0);

const Elapsed = Arbitrary.map(Arbitrary.schema(Schema.Int), (value) =>
  Math.abs(value)
);

const Call = Schema.TaggedStruct("Call", {});

const Finish = Schema.TaggedStruct("Finish", {
  outcome: Schema.Literals(["success", "fault", "refusal", "interrupted"]),
});

const Wait = Schema.TaggedStruct("Wait", {
  millis: Schema.Int.check(Schema.isBetween({ maximum: 60_000, minimum: 0 })),
});

const Step = Schema.Union([Call, Finish, Wait]);

type Step = typeof Step.Type;

const Steps = Arbitrary.schema(Schema.Array(Step));

interface Run {
  readonly inFlight: readonly Ticket[];
  readonly now: number;
  readonly state: BreakerState;
}

const callAt = (current: Run): Run => {
  const decision = admit(current.state, current.now);

  return decision.ticket === undefined
    ? { ...current, state: decision.state }
    : {
        ...current,
        inFlight: [...current.inFlight, decision.ticket],
        state: decision.state,
      };
};

const finishOldest = (
  current: Run,
  outcome: (typeof Finish.Type)["outcome"]
) => {
  const [ticket, ...rest] = current.inFlight;

  if (ticket === undefined) {
    return current;
  }

  return {
    ...current,
    inFlight: rest,
    state: settle(current.state, ticket, outcome, current.now, POLICY),
  };
};

const step = (current: Run, next: Step): Run => {
  if (Schema.is(Wait)(next)) {
    return { ...current, now: current.now + next.millis };
  }

  return Schema.is(Finish)(next)
    ? finishOldest(current, next.outcome)
    : callAt(current);
};

const START: Run = { inFlight: [], now: 0, state: CLOSED };

const run = (steps: readonly Step[]): Run => steps.reduce(step, START);

const history = (steps: readonly Step[]): readonly Run[] => {
  const runs: Run[] = [START];
  let current = START;

  for (const next of steps) {
    current = step(current, next);
    runs.push(current);
  }

  return runs;
};

const TRIP: readonly Step[] = Array.from({ length: POLICY.threshold }).flatMap(
  (): Step[] => [Call.make({}), Finish.make({ outcome: "fault" })]
);

const tripRun = (steps: readonly Step[]): Run => {
  const current = run(steps);

  const drained = current.inFlight.reduce<Run>(
    (pending) => finishOldest(pending, "interrupted"),
    current
  );

  return TRIP.reduce(step, drained);
};

const withoutProbe = (state: BreakerState): BreakerState =>
  BreakerState.$is("HalfOpen")(state)
    ? settle(state, "probe", "interrupted", 0, POLICY)
    : state;

class Refused extends Schema.TaggedError<Refused>()("Refused", {}) {
  readonly status = 422;
}

const DEPENDENCY = "payments";

const COOLDOWN = Duration.millis(POLICY.cooldownMillis);

const timedOut = Effect.fail(
  new OutcomeUnknown({ operation: "payments.charge" })
);

const bodyOf = (response: HttpServerResponse.HttpServerResponse) =>
  Effect.promise(async () => HttpServerResponse.toWeb(response).json());

const tripped = Effect.gen(function* trip() {
  const breaker = yield* makeBreaker(DEPENDENCY, POLICY);

  yield* Effect.forEach(
    Array.from({ length: POLICY.threshold }),
    () => Effect.ignore(breaker.protect(timedOut)),
    { concurrency: 1 }
  );

  return breaker;
});

describe(admit, () => {
  it("should let a call through when the breaker is closed", () => {
    const decision = admit(CLOSED, 0);

    assert.deepStrictEqual(decision, { state: CLOSED, ticket: "call" });
  });

  it("should reject a call while the breaker is open", () => {
    const decision = admit(OPEN_AT_ZERO, POLICY.cooldownMillis - 1);

    assert.deepStrictEqual(decision, {
      retryAfterMillis: 1,
      state: OPEN_AT_ZERO,
      ticket: undefined,
    });
  });

  it("should let one probe through once the cooldown is over", () => {
    const decision = admit(OPEN_AT_ZERO, POLICY.cooldownMillis);

    assert.deepStrictEqual(decision, {
      state: BreakerState.HalfOpen({ since: POLICY.cooldownMillis }),
      ticket: "probe",
    });
  });

  it("should reject the other calls while the probe is in flight", () => {
    const decision = admit(HALF_OPEN, 0);

    assert.deepStrictEqual(decision, {
      retryAfterMillis: 0,
      state: HALF_OPEN,
      ticket: undefined,
    });
  });
});

describe(settle, () => {
  it("should open the breaker after the threshold of consecutive faults", () => {
    const state = failTimes(POLICY.threshold, 1000);

    assert.deepStrictEqual(
      state,
      BreakerState.Open({ until: 1000 + POLICY.cooldownMillis })
    );
  });

  it("should stay closed for one fault less than the threshold", () => {
    const state = failTimes(POLICY.threshold - 1, 0);

    assert.deepStrictEqual(
      state,
      BreakerState.Closed({ failures: POLICY.threshold - 1 })
    );
  });

  it("should start the count again after a success", () => {
    const almost = failTimes(POLICY.threshold - 1, 0);

    const state = settle(almost, "call", "success", 0, POLICY);

    assert.deepStrictEqual(state, CLOSED);
  });

  it("should not count a refusal as a fault", () => {
    const almost = failTimes(POLICY.threshold - 1, 0);

    const state = settle(almost, "call", "refusal", 0, POLICY);

    assert.deepStrictEqual(state, CLOSED);
  });

  it("should close the breaker when the probe succeeds", () => {
    const state = settle(HALF_OPEN, "probe", "success", 0, POLICY);

    assert.deepStrictEqual(state, CLOSED);
  });

  it("should open the breaker again when the probe fails", () => {
    const state = settle(HALF_OPEN, "probe", "fault", 500, POLICY);

    assert.deepStrictEqual(
      state,
      BreakerState.Open({ until: 500 + POLICY.cooldownMillis })
    );
  });

  it("should let the next call probe when the probe is interrupted", () => {
    const state = settle(HALF_OPEN, "probe", "interrupted", 500, POLICY);

    assert.strictEqual(admit(state, 500).ticket, "probe");
  });

  it("should ignore a late result of a call that started before the breaker opened", () => {
    const state = settle(OPEN_AT_ZERO, "call", "success", 1, POLICY);

    assert.deepStrictEqual(state, OPEN_AT_ZERO);
  });

  it("should ignore a late result of a call while the probe is in flight", () => {
    const state = settle(HALF_OPEN, "call", "success", 1, POLICY);

    assert.deepStrictEqual(state, HALF_OPEN);
  });
});

describe(statusAt, () => {
  it("should report each state by its name", () => {
    assert.deepStrictEqual(
      [statusAt(CLOSED, 0), statusAt(OPEN_AT_ZERO, 0), statusAt(HALF_OPEN, 0)],
      ["closed", "open", "half-open"]
    );
  });

  it("should report half-open once the cooldown of an open breaker is over", () => {
    assert.strictEqual(
      statusAt(OPEN_AT_ZERO, POLICY.cooldownMillis),
      "half-open"
    );
  });
});

describe(makeBreaker, () => {
  it.effect("should give the result of a call while closed", () =>
    Effect.gen(function* closed() {
      const breaker = yield* makeBreaker(DEPENDENCY, POLICY);

      const result = yield* breaker.protect(Effect.succeed("charged"));
      const status = yield* breaker.status;

      assert.strictEqual(result, "charged");
      assert.strictEqual(status, "closed");
    })
  );

  it.effect(
    "should fail fast without the call after the threshold of faults",
    () =>
      Effect.gen(function* open() {
        const breaker = yield* tripped;
        let called = false;

        const error = yield* Effect.flip(
          breaker.protect(
            Effect.sync(() => {
              called = true;
            })
          )
        );

        const status = yield* breaker.status;

        assert.instanceOf(error, CircuitOpen);
        assert.strictEqual(error.dependency, DEPENDENCY);
        assert.strictEqual(error.retryAfterSeconds, 30);
        assert.isFalse(called);
        assert.strictEqual(status, "open");
      })
  );

  it.effect("should keep the failure of the call it lets through", () =>
    Effect.gen(function* failure() {
      const breaker = yield* makeBreaker(DEPENDENCY, POLICY);

      const error = yield* Effect.flip(breaker.protect(timedOut));

      assert.instanceOf(error, OutcomeUnknown);
    })
  );

  it.effect("should not open for refusals of the dependency", () =>
    Effect.gen(function* refusals() {
      const breaker = yield* makeBreaker(DEPENDENCY, POLICY);

      yield* Effect.forEach(
        Array.from({ length: POLICY.threshold }),
        () => Effect.ignore(breaker.protect(Effect.fail(new Refused()))),
        { concurrency: 1 }
      );

      const status = yield* breaker.status;

      assert.strictEqual(status, "closed");
    })
  );

  it.effect("should count a defect as a fault", () =>
    Effect.gen(function* defects() {
      const breaker = yield* makeBreaker(DEPENDENCY, POLICY);

      yield* Effect.forEach(
        Array.from({ length: POLICY.threshold }),
        () => Effect.exit(breaker.protect(Effect.die("client blew up"))),
        { concurrency: 1 }
      );

      const status = yield* breaker.status;

      assert.strictEqual(status, "open");
    })
  );

  it.effect(
    "should close again when the probe after the cooldown succeeds",
    () =>
      Effect.gen(function* recovered() {
        const breaker = yield* tripped;

        yield* TestClock.adjust(COOLDOWN);
        const result = yield* breaker.protect(Effect.succeed("charged"));
        const status = yield* breaker.status;

        assert.strictEqual(result, "charged");
        assert.strictEqual(status, "closed");
      })
  );

  it.effect("should reject other calls while the probe is in flight", () =>
    Effect.gen(function* probing() {
      const breaker = yield* tripped;
      yield* TestClock.adjust(COOLDOWN);

      const probe = yield* Effect.forkChild(breaker.protect(Effect.never));
      yield* Effect.yieldNow;

      const error = yield* Effect.flip(
        breaker.protect(Effect.succeed("charged"))
      );

      assert.instanceOf(error, CircuitOpen);
      yield* Fiber.interrupt(probe);
    })
  );

  it.effect(
    "should let the next call probe when the probe is interrupted",
    () =>
      Effect.gen(function* interrupted() {
        const breaker = yield* tripped;
        yield* TestClock.adjust(COOLDOWN);

        const probe = yield* Effect.forkChild(breaker.protect(Effect.never));
        yield* Effect.yieldNow;
        yield* Fiber.interrupt(probe);
        const result = yield* breaker.protect(Effect.succeed("charged"));

        assert.strictEqual(result, "charged");
      })
  );

  it.effect("should fail its readiness check only while open", () =>
    Effect.gen(function* readiness() {
      const breaker = yield* makeBreaker(DEPENDENCY, POLICY);
      yield* breaker.readiness.verify;

      yield* Effect.forEach(
        Array.from({ length: POLICY.threshold }),
        () => Effect.ignore(breaker.protect(timedOut)),
        { concurrency: 1 }
      );
      const error = yield* Effect.flip(breaker.readiness.verify);
      yield* TestClock.adjust(COOLDOWN);
      yield* breaker.readiness.verify;

      const status = yield* breaker.status;

      assert.strictEqual(breaker.readiness.name, "circuit:payments");
      assert.include(error.message, "payments");
      assert.strictEqual(status, "half-open");
    })
  );
});

describe(CircuitOpen, () => {
  it.effect(
    "should answer an open circuit as a 503 fault with Retry-After",
    () =>
      Effect.gen(function* answered() {
        const cause = Cause.fail(
          new CircuitOpen({ dependency: DEPENDENCY, retryAfterSeconds: 7 })
        );

        const response = yield* toErrorResponse(cause);

        const body = yield* bodyOf(response);

        assert.strictEqual(response.status, 503);
        assert.strictEqual(response.headers["retry-after"], "7");
        assert.deepStrictEqual(body, { message: "Service Unavailable" });
      })
  );
});

describe("the breaker policy", () => {
  it("should open after more than one fault", () => {
    assert.isAbove(BREAKER_POLICY.threshold, 1);
  });

  it("should wait longer than one outbound timeout before it probes", () => {
    assert.isTrue(
      Duration.isGreaterThan(
        Duration.millis(BREAKER_POLICY.cooldownMillis),
        OUTBOUND_TIMEOUT
      )
    );
  });
});

describe("the breaker state machine", () => {
  it.prop(
    "should always reject every call while open and before the cooldown ends",
    [Steps, Elapsed],
    ([steps, elapsed]) => {
      const { now, state } = tripRun(steps);

      if (!BreakerState.$is("Open")(state)) {
        assert.fail("the breaker did not open after the threshold of faults");
      }

      const decision = admit(state, now + (elapsed % (state.until - now)));

      assert.isUndefined(decision.ticket);
      assert.strictEqual(decision.state, state);
    }
  );

  it.prop(
    "should never have more than one probe in flight",
    [Steps],
    ([steps]) => {
      for (const { inFlight } of history(steps)) {
        assert.isAtMost(
          inFlight.filter((ticket) => ticket === "probe").length,
          1
        );
      }
    }
  );

  it.prop(
    "should always keep the failure count below the threshold while closed",
    [Steps],
    ([steps]) => {
      for (const { state } of history(steps)) {
        if (BreakerState.$is("Closed")(state)) {
          assert.isBelow(state.failures, POLICY.threshold);
        }
      }
    }
  );

  it.prop(
    "should always open after exactly the threshold of consecutive faults from closed",
    [Steps],
    ([steps]) => {
      for (const { now, state } of history(steps)) {
        if (BreakerState.$is("Closed")(state)) {
          const before = failTimes(
            POLICY.threshold - state.failures - 1,
            now,
            state
          );

          assert.strictEqual(statusAt(before, now), "closed");
          assert.strictEqual(statusAt(failTimes(1, now, before), now), "open");
        }
      }
    }
  );

  it.prop(
    "should always close again after the cooldown and one successful probe",
    [Steps],
    ([steps]) => {
      const { now, state } = run(steps);
      const later = now + POLICY.cooldownMillis;
      const probe = admit(withoutProbe(state), later);

      if (probe.ticket === undefined) {
        assert.fail("the breaker rejected a call after the cooldown");
      }

      assert.deepStrictEqual(
        settle(probe.state, probe.ticket, "success", later, POLICY),
        CLOSED
      );
    }
  );
});

const SPEC_MODULES = {
  CircuitBreaker: readFileSync(
    path.join(import.meta.dirname, "CircuitBreaker.tla"),
    "utf-8"
  ),
};

const CONFORM_CONFIG = readFileSync(
  path.join(import.meta.dirname, "CircuitBreaker.conform.cfg"),
  "utf-8"
);

const readConstant = (name: string): number => {
  const value = Number(
    new RegExp(String.raw`^\s*${name}\s*=\s*(?<n>\d+)\s*$`, "mu").exec(
      CONFORM_CONFIG
    )?.groups?.n
  );

  if (!Number.isSafeInteger(value)) {
    throw new TypeError(
      `CircuitBreaker.conform.cfg has no "${name} = <n>" line.`
    );
  }

  return value;
};

const SPEC_POLICY: BreakerPolicy = {
  cooldownMillis: readConstant("Cooldown"),
  threshold: readConstant("Threshold"),
};

const SPEC_TIMEOUT = readConstant("Timeout");

const SPEC_MAX_TIME = readConstant("MaxTime");

const WORKERS = ["w1", "w2", "w3"] as const;

type Worker = (typeof WORKERS)[number];

type Job = "idle" | Ticket;

const Start = Schema.TaggedStruct("Start", {});

const End = Schema.TaggedStruct("End", {
  outcome: Schema.Literals(["success", "fault", "refusal", "interrupted"]),
  pick: Schema.Int.check(Schema.isBetween({ maximum: 2, minimum: 0 })),
});

const Tick = Schema.TaggedStruct("Tick", {});

const SpecStep = Schema.Union([Start, End, Tick]);

type SpecStep = typeof SpecStep.Type;

const LongSpecSteps = Arbitrary.schema(
  Schema.Array(SpecStep).check(Schema.isMinLength(30), Schema.isMaxLength(60))
);

interface SpecRun {
  readonly jobs: Readonly<Record<Worker, Job>>;
  readonly now: number;
  readonly starts: Readonly<Record<Worker, number>>;
  readonly state: BreakerState;
  readonly trace: readonly Observation[];
}

const modeOf = (state: BreakerState) =>
  BreakerState.$match(state, {
    Closed: () => "closed",
    HalfOpen: () => "half-open",
    Open: () => "open",
  });

const observe = (
  current: Omit<SpecRun, "trace">,
  action?: Pick<Observation, "action" | "params">
): Observation => {
  const busy = WORKERS.filter((worker) => current.jobs[worker] !== "idle");

  const state = {
    failures: BreakerState.$is("Closed")(current.state)
      ? current.state.failures
      : 0,
    mode: modeOf(current.state),
    now: current.now,
    start: {
      ...Object.fromEntries(
        busy.map((worker) => [worker, current.starts[worker]])
      ),
      "...": 0,
    },
    worker: current.jobs,
  };

  return BreakerState.$is("Open")(current.state)
    ? { ...action, state: { ...state, until: current.state.until } }
    : { ...action, state };
};

const record = (
  current: SpecRun,
  action: Pick<Observation, "action" | "params">,
  next: Omit<SpecRun, "trace">
): SpecRun => ({
  ...next,
  trace: [...current.trace, observe(next, action)],
});

const startCall = (current: SpecRun, worker: Worker): SpecRun => {
  if (current.jobs[worker] !== "idle") {
    return current;
  }

  const decision = admit(current.state, current.now);

  if (decision.ticket === undefined) {
    return current;
  }

  return record(
    current,
    { action: "Admit", params: { w: worker } },
    {
      ...current,
      jobs: { ...current.jobs, [worker]: decision.ticket },
      starts: { ...current.starts, [worker]: current.now },
      state: decision.state,
    }
  );
};

const endCall = (
  current: SpecRun,
  worker: Worker,
  outcome: (typeof End.Type)["outcome"]
): SpecRun => {
  const ticket = current.jobs[worker];

  if (ticket === "idle") {
    return current;
  }

  return record(
    current,
    { action: "Finish", params: { o: outcome, w: worker } },
    {
      ...current,
      jobs: { ...current.jobs, [worker]: "idle" },
      state: settle(current.state, ticket, outcome, current.now, SPEC_POLICY),
    }
  );
};

const endTimedOutCalls = (current: SpecRun): SpecRun =>
  WORKERS.reduce(
    (pending, worker) =>
      pending.jobs[worker] !== "idle" &&
      pending.now + 1 - pending.starts[worker] > SPEC_TIMEOUT
        ? endCall(pending, worker, "fault")
        : pending,
    current
  );

const tick = (current: SpecRun): SpecRun => {
  const ended = endTimedOutCalls(current);

  if (ended.now >= SPEC_MAX_TIME) {
    throw new Error(
      `The run reached MaxTime = ${String(SPEC_MAX_TIME)} of CircuitBreaker.conform.cfg. Make MaxTime larger; the check would give a false mismatch.`
    );
  }

  return record(ended, { action: "Tick" }, { ...ended, now: ended.now + 1 });
};

const specStep = (current: SpecRun, next: SpecStep): SpecRun => {
  if (Schema.is(Tick)(next)) {
    return tick(current);
  }

  const busy = WORKERS.filter((worker) => current.jobs[worker] !== "idle");

  if (Schema.is(End)(next)) {
    const worker = busy[next.pick % Math.max(1, busy.length)];

    return worker === undefined
      ? current
      : endCall(current, worker, next.outcome);
  }

  const idle = WORKERS.find((worker) => current.jobs[worker] === "idle");

  return idle === undefined ? current : startCall(current, idle);
};

const IDLE: Record<Worker, Job> = { w1: "idle", w2: "idle", w3: "idle" };

const SPEC_START: Omit<SpecRun, "trace"> = {
  jobs: IDLE,
  now: 0,
  starts: { w1: 0, w2: 0, w3: 0 },
  state: CLOSED,
};

const specTrace = (steps: readonly SpecStep[]): readonly Observation[] =>
  steps.reduce(specStep, { ...SPEC_START, trace: [observe(SPEC_START)] }).trace;

const conformCircuitBreaker = (trace: readonly Observation[]) =>
  conform({
    config: CONFORM_CONFIG,
    modules: SPEC_MODULES,
    root: "CircuitBreaker",
    trace: [...trace],
  });

const describeMismatch = (
  result: ConformResult,
  trace: readonly Observation[]
) =>
  [
    `The run does not conform to CircuitBreaker.tla: ${result.status} at observation ${String(result.failed?.index ?? result.line)}.`,
    result.message ?? "",
    `Before: ${JSON.stringify(result.before)}`,
    `Observed: ${JSON.stringify(result.failed?.observation)}`,
    `Nearest spec steps: ${JSON.stringify(result.nearest)}`,
    "Trace (one spec step for each line, the first is the start):",
    ...trace.map(
      (observation, index) =>
        `  ${String(index + 1)}: ${observation.action ?? "Init"} ${JSON.stringify(observation.params ?? {})} ${JSON.stringify(observation.state)}`
    ),
  ].join("\n");

describe("the breaker against CircuitBreaker.tla", () => {
  it.prop(
    "should always take only the steps that the Design Spec allows",
    [LongSpecSteps],
    ([steps]) => {
      const trace = specTrace(steps);

      const result = conformCircuitBreaker(trace);

      if (result.status !== "conforms") {
        assert.fail(describeMismatch(result, trace));
      }
    }
  );

  it("should not conform when two calls are the probe at the same time", () => {
    const trippedTrace = specTrace([
      Start.make({}),
      End.make({ outcome: "fault", pick: 0 }),
      Start.make({}),
      End.make({ outcome: "fault", pick: 0 }),
      Tick.make({}),
      Tick.make({}),
      Tick.make({}),
      Start.make({}),
    ]);

    const secondProbe: Observation = {
      action: "Admit",
      params: { w: "w2" },
      state: {
        failures: 0,
        mode: "half-open",
        now: 3,
        worker: { w1: "probe", w2: "probe", w3: "idle" },
      },
    };

    const result = conformCircuitBreaker([...trippedTrace, secondProbe]);

    assert.strictEqual(result.status, "mismatch");
    assert.strictEqual(result.failed?.index, trippedTrace.length + 1);
  });
});
