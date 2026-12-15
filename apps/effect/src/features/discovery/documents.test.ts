import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { SecurityUri } from "#shared/config.ts";

import type { Contract } from "./documents.ts";
import {
  apiCatalog,
  linkHeader,
  llmsTxt,
  operationsOf,
  robotsTxt,
  securityTxt,
  TRAINING_CRAWLERS,
} from "./documents.ts";

const BASE = new URL("https://api.example.com/some/path");

const CONTRACT: Contract = {
  info: {
    description: "Orders for the bakery",
    title: "Bakery API",
    version: "2.0.0",
  },
  paths: {
    "/orders": {
      get: { operationId: "orders.list", responses: { 200: {} } },
      post: {
        description: "Places one order.",
        operationId: "orders.create",
        responses: { 201: {}, 400: {} },
        summary: "Place an order",
      },
    },
  },
};

const DOCS = [
  { description: "The contract.", path: "/openapi", title: "OpenAPI" },
] as const;

describe(operationsOf, () => {
  it("should list each operation in contract order with an absolute link", () => {
    const operations = operationsOf(CONTRACT, BASE);

    assert.deepStrictEqual(
      operations.map(({ href, method, title }) => ({ href, method, title })),
      [
        {
          href: "https://api.example.com/orders",
          method: "GET",
          title: "orders.list",
        },
        {
          href: "https://api.example.com/orders",
          method: "POST",
          title: "Place an order",
        },
      ]
    );
  });

  it("should fall back to the method and path when the operation has no name", () => {
    const contract: Contract = { ...CONTRACT, paths: { "/x": { get: {} } } };

    const [operation] = operationsOf(contract, BASE);

    assert.strictEqual(operation?.title, "GET /x");
  });
});

describe(llmsTxt, () => {
  it("should start with the title and the summary blockquote of llmstxt.org", () => {
    const text = llmsTxt(CONTRACT, BASE, DOCS);

    assert.isTrue(
      text.startsWith("# Bakery API\n\n> Orders for the bakery\n"),
      text
    );
  });

  it("should link the docs with absolute URLs", () => {
    const text = llmsTxt(CONTRACT, BASE, DOCS);

    assert.include(
      text,
      "- [OpenAPI](https://api.example.com/openapi): The contract."
    );
  });

  it("should end with the next actions of the contract", () => {
    const text = llmsTxt(CONTRACT, BASE, DOCS);

    assert.isTrue(
      text.endsWith(
        "## Next actions\n\n- GET [orders.list](https://api.example.com/orders)\n- POST [Place an order](https://api.example.com/orders)\n"
      ),
      text
    );
  });

  it("should list the statuses of each operation", () => {
    const text = llmsTxt(CONTRACT, BASE, DOCS);

    assert.include(
      text,
      "### POST /orders\n\nPlace an order\n\nPlaces one order.\n\nStatuses: 201, 400"
    );
  });

  it.effect.prop(
    "should always write each next action as one valid Markdown link line",
    [Schema.Array(Schema.String)],
    ([summaries]) =>
      Effect.sync(() => {
        const contract = contractWithSummaries(summaries);

        const text = llmsTxt(contract, BASE, []);

        const actions = text.split("## Next actions\n\n")[1] ?? "";
        const lines = actions.split("\n").filter((line) => line.length > 0);

        assert.strictEqual(lines.length, summaries.length);

        for (const line of lines) {
          assert.match(line, NEXT_ACTION_LINE);
        }
      })
  );
});

describe(apiCatalog, () => {
  it("should anchor the RFC 9727 linkset at the origin and link the service documents", () => {
    const catalog = apiCatalog(BASE, {
      guide: "/llms.txt",
      openapi: "/openapi",
      reference: "/openapi/docs",
      status: "/health/ready",
    });

    const [context] = catalog.linkset;
    assert.strictEqual(context?.anchor, "https://api.example.com/");
    assert.strictEqual(
      context?.["service-desc"][0]?.href,
      "https://api.example.com/openapi"
    );
    assert.strictEqual(
      context?.status[0]?.href,
      "https://api.example.com/health/ready"
    );
  });
});

describe(linkHeader, () => {
  it("should advertise the guide, the contract, the reference and the catalog (RFC 8288)", () => {
    const header = linkHeader({
      catalog: "/.well-known/api-catalog",
      guide: "/llms.txt",
      openapi: "/openapi",
      reference: "/openapi/docs",
    });

    assert.deepStrictEqual(
      [...header.matchAll(/rel="(?<rel>[^"]+)"/gu)].map(
        (match) => match.groups?.rel
      ),
      ["describedby", "service-desc", "service-doc", "api-catalog"]
    );
  });
});

describe(robotsTxt, () => {
  it("should allow search and grounding but refuse training in the Content Signal", () => {
    const text = robotsTxt({ disallow: [], guide: "/llms.txt" });

    assert.include(
      text,
      "User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\n"
    );
  });

  it("should keep the training crawlers out of the whole site", () => {
    const text = robotsTxt({ disallow: [], guide: "/llms.txt" });

    const trainingGroup = TRAINING_CRAWLERS.map(
      (agent) => `User-agent: ${agent}\n`
    ).join("");

    assert.include(text, `${trainingGroup}Disallow: /\n`);
  });

  it("should keep every crawler out of the given paths", () => {
    const text = robotsTxt({ disallow: ["/health/"], guide: "/llms.txt" });

    assert.include(text, "Disallow: /health/\nAllow: /\n");
  });
});

describe(securityTxt, () => {
  it("should write the contact, the expiry and the canonical URL of RFC 9116", () => {
    const text = securityTxt(BASE, "/.well-known/security.txt", {
      contact: SecurityUri.make("mailto:security@example.com"),
      expires: new Date("2027-06-30T00:00:00Z"),
      policy: undefined,
    });

    assert.strictEqual(
      text,
      "Contact: mailto:security@example.com\nExpires: 2027-06-30T00:00:00.000Z\nCanonical: https://api.example.com/.well-known/security.txt\n"
    );
  });

  it("should link the disclosure policy when there is one", () => {
    const text = securityTxt(BASE, "/.well-known/security.txt", {
      contact: SecurityUri.make("mailto:security@example.com"),
      expires: new Date("2027-06-30T00:00:00Z"),
      policy: SecurityUri.make("https://example.com/policy"),
    });

    assert.include(text, "\nPolicy: https://example.com/policy\n");
  });
});

const NEXT_ACTION_LINE =
  /^- GET \[(?:[^\\[\]\n]|\\.)*\]\(https:\/\/api\.example\.com\/op\d+\)$/u;

const contractWithSummaries = (summaries: readonly string[]): Contract => ({
  info: { title: "T", version: "1" },
  paths: Object.fromEntries(
    summaries.map((summary, index) => [
      `/op${index}`,
      { get: { summary: `${summary}!` } },
    ])
  ),
});
