import type { SecurityContact } from "#shared/config.ts";

import type { Linkset } from "./api.ts";
import { MARKDOWN } from "./api.ts";

export const DISCOVERY_CACHE_CONTROL = "public, max-age=3600";

const METHODS = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
] as const;

interface ContractOperation {
  readonly description?: string | undefined;
  readonly operationId?: string | undefined;
  readonly responses?: Readonly<
    Record<string, { readonly description?: string | undefined }>
  >;
  readonly summary?: string | undefined;
}

type ContractPathItem = {
  readonly [Method in (typeof METHODS)[number]]?: ContractOperation | undefined;
};

export interface Contract {
  readonly info: {
    readonly description?: string | undefined;
    readonly title: string;
    readonly version: string;
  };
  readonly paths: Readonly<Record<string, ContractPathItem>>;
}

interface Operation {
  readonly description: string | undefined;
  readonly href: string;
  readonly method: string;
  readonly path: string;
  readonly statuses: readonly string[];
  readonly title: string;
}

interface DocLink {
  readonly description: string;
  readonly path: string;
  readonly title: string;
}

const nonEmpty = (value: string | undefined): string | undefined =>
  value === undefined || value.trim().length === 0 ? undefined : value.trim();

const absoluteUrl = (base: URL, path: string): string =>
  new URL(path, base.origin).href;

export const operationsOf = (contract: Contract, base: URL): Operation[] =>
  Object.entries(contract.paths).flatMap(([path, item]) =>
    METHODS.flatMap((key) => {
      const operation = item[key];

      if (operation === undefined) {
        return [];
      }

      const method = key.toUpperCase();

      return [
        {
          description: nonEmpty(operation.description),
          href: absoluteUrl(base, path),
          method,
          path,
          statuses: Object.keys(operation.responses ?? {}),
          title:
            nonEmpty(operation.summary) ??
            nonEmpty(operation.operationId) ??
            `${method} ${path}`,
        },
      ];
    })
  );

const escapeLinkText = (text: string): string =>
  text.replaceAll(/[[\]\\]/gu, String.raw`\$&`);

const oneLine = (text: string): string => text.replaceAll(/\s+/gu, " ");

const docsSection = (docs: readonly DocLink[], base: URL): string[] => [
  "## Docs",
  "",
  ...docs.map(
    (doc) =>
      `- [${escapeLinkText(doc.title)}](${absoluteUrl(base, doc.path)}): ${oneLine(doc.description)}`
  ),
];

const operationSection = (operation: Operation): string[] => [
  `### ${operation.method} ${operation.path}`,
  "",
  oneLine(operation.title),
  ...(operation.description === undefined
    ? []
    : ["", oneLine(operation.description)]),
  ...(operation.statuses.length === 0
    ? []
    : ["", `Statuses: ${operation.statuses.join(", ")}`]),
  "",
];

const nextActionsSection = (operations: readonly Operation[]): string[] => [
  "## Next actions",
  "",
  ...operations.map(
    (operation) =>
      `- ${operation.method} [${escapeLinkText(oneLine(operation.title))}](${operation.href})`
  ),
];

export const llmsTxt = (
  contract: Contract,
  base: URL,
  docs: readonly DocLink[]
): string => {
  const operations = operationsOf(contract, base);
  const description = nonEmpty(contract.info.description);

  const lines = [
    `# ${oneLine(contract.info.title)}`,
    "",
    ...(description === undefined ? [] : [`> ${oneLine(description)}`, ""]),
    `Version ${contract.info.version}. Base URL: ${base.origin}`,
    "",
    ...docsSection(docs, base),
    "",
    "## Operations",
    "",
    ...operations.flatMap(operationSection),
    ...nextActionsSection(operations),
  ];

  return `${lines.join("\n")}\n`;
};

interface CatalogPaths {
  readonly guide: string;
  readonly openapi: string;
  readonly reference: string;
  readonly status: string;
}

const OPENAPI_MEDIA_TYPE = "application/vnd.oai.openapi+json";

export const apiCatalog = (base: URL, paths: CatalogPaths): Linkset => ({
  linkset: [
    {
      anchor: absoluteUrl(base, "/"),
      describedby: [{ href: absoluteUrl(base, paths.guide), type: MARKDOWN }],
      "service-desc": [
        { href: absoluteUrl(base, paths.openapi), type: OPENAPI_MEDIA_TYPE },
      ],
      "service-doc": [
        { href: absoluteUrl(base, paths.reference), type: "text/html" },
      ],
      status: [
        { href: absoluteUrl(base, paths.status), type: "application/json" },
      ],
    },
  ],
});

interface HeaderLinks {
  readonly catalog: string;
  readonly guide: string;
  readonly openapi: string;
  readonly reference: string;
}

export const linkHeader = (links: HeaderLinks): string =>
  [
    `<${links.guide}>; rel="describedby"; type="${MARKDOWN}"`,
    `<${links.openapi}>; rel="service-desc"; type="${OPENAPI_MEDIA_TYPE}"`,
    `<${links.reference}>; rel="service-doc"; type="text/html"`,
    `<${links.catalog}>; rel="api-catalog"`,
  ].join(", ");

export const TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "meta-externalagent",
] as const;

interface RobotsRules {
  readonly disallow: readonly string[];
  readonly guide: string;
}

export const robotsTxt = (rules: RobotsRules): string =>
  `${[
    `# Agents: read ${rules.guide} first.`,
    "# Content Signals: https://contentsignals.org",
    "",
    ...TRAINING_CRAWLERS.map((agent) => `User-agent: ${agent}`),
    "Disallow: /",
    "",
    "User-agent: *",
    "Content-Signal: search=yes, ai-input=yes, ai-train=no",
    ...rules.disallow.map((path) => `Disallow: ${path}`),
    "Allow: /",
  ].join("\n")}\n`;

export const securityTxt = (
  base: URL,
  path: string,
  security: SecurityContact
): string =>
  `${[
    `Contact: ${security.contact}`,
    `Expires: ${security.expires.toISOString()}`,
    `Canonical: ${absoluteUrl(base, path)}`,
    ...(security.policy === undefined ? [] : [`Policy: ${security.policy}`]),
  ].join("\n")}\n`;
