import { RuleTester } from "oxlint/plugins-dev";

import { noCurrentDateRule } from "./no-current-date.ts";

new RuleTester().run("no-current-date", noCurrentDateRule, {
  valid: [
    "const epoch = new Date(0);",
    "const parsed = new Date(value);",
    "const expires = new Date(now + ttl);",
    "const copy = new globalThis.Date(value);",
    'import { Date } from "./calendar.ts"; const today = new Date();',
    "const read = (Date) => new Date();",
    "const now = yield* DateTime.now;",
    "const isDate = value instanceof Date;",
  ],
  invalid: [
    {
      code: "const now = new Date();",
      errors: [{ messageId: "currentDate" }],
    },
    {
      code: "const now = new Date;",
      errors: [{ messageId: "currentDate" }],
    },
    {
      code: "const stamp = Date();",
      errors: [{ messageId: "currentDate" }],
    },
    {
      code: "const now = new globalThis.Date();",
      errors: [{ messageId: "currentDate" }],
    },
    {
      code: "const updated = () => new Date().toISOString();",
      errors: [{ messageId: "currentDate" }],
    },
  ],
});
