import { assert, describe, it } from "@effect/vitest";

import { matchStaticRoute } from "#server/route-match.ts";

describe(matchStaticRoute, () => {
  const matches = matchStaticRoute("/mcp");

  it("matches the MCP POST and OPTIONS routes in both URL forms", () => {
    assert.isTrue(matches("POST", "/mcp"));
    assert.isTrue(matches("OPTIONS", "/mcp/?source=browser"));
    assert.isTrue(matches("OPTIONS", "https://example.test/mcp"));
  });

  it("does not match other methods or paths", () => {
    assert.isFalse(matches("DELETE", "/mcp"));
    assert.isFalse(matches("GET", "/mcp"));
    assert.isFalse(matches("POST", "/mcp-not-selected"));
    assert.isFalse(matches("OPTIONS", "/mcp/other"));
  });
});
