import { RuleTester } from "oxlint/plugins-dev";

import { yieldInCallArgumentRule } from "./yield-in-call-argument.ts";

new RuleTester().run("yield-in-call-argument", yieldInCallArgumentRule, {
  valid: [
    "function* run() { const client = yield* Client; return make(client); }",
    "function* run() { return yield* make(client); }",
    "function* run() { yield* Effect.log(message); }",
    "function* run() { const ids = yield* Effect.forEach(items, (item) => fetch(item)); }",
    "function* run() { yield* Effect.all([first, second]); }",
    "function* run() { const value = yield* Ref.get(ref); expect(value).toBe(1); }",
    "function* run() { make(function* inner() { const client = yield* Client; return client; }); }",
    "function* run() { const next = yield value; return make(next); }",
  ],
  invalid: [
    {
      code: "function* run() { return make(yield* Client); }",
      errors: [{ messageId: "yieldInArgument" }],
    },
    {
      code: "function* run() { expect(yield* Ref.get(ref)).toBe(1); }",
      errors: [{ messageId: "yieldInArgument" }],
    },
    {
      code: "function* run() { return make(yield* Client, yield* Session, config); }",
      errors: [
        { messageId: "yieldInArgument" },
        { messageId: "yieldInArgument" },
      ],
    },
    {
      code: "function* run() { return make({ client: yield* Client }); }",
      errors: [{ messageId: "yieldInArgument" }],
    },
    {
      code: "function* run() { return new Server(yield* Port); }",
      errors: [{ messageId: "yieldInArgument" }],
    },
    {
      code: "function* run() { return toHeaders((yield* readHeaders).trim()); }",
      errors: [{ messageId: "yieldInArgument" }],
    },
  ],
});
