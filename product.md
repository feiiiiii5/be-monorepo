# Product

## Vision

be-monorepo is a production-grade starting point for TypeScript backend services. A developer or a coding agent can add a feature to it fast, and the repo's checks catch the mistakes before a human reviews the change. It shows one correct way to do the hard parts (failures, resilience, observability, security and tests), so each new service does not decide them again.

## Users

Two developer users, in priority order. When a change helps one of them and hurts the other, the maintainer wins.

1. **The maintainer** starts their next backend service from this repo. Problem: each new service decides the same hard parts again (failure handling, timeouts, probes, telemetry, security checks, test rules). Then the services do not agree with each other.
2. **A public TypeScript developer** forks the repo for the same reason. Problem: most templates stop before production concerns. We do not add a feature that only unknown users need.

A **coding agent** does the work for these two users. Problem: the agent must change the code safely, without a human who checks each line. `AGENTS.md`, the glossaries, the ADRs, the skills and the quality gates exist mostly for this user.

## Core features

### Runtime

`apps/effect` is the **target app**. All new features go here.

- Three health Probes (Startup, Liveness, Readiness) that answer with a Health Report. See [the Effect glossary](apps/effect/GLOSSARY.md) for these terms.
- An OpenAPI document and a Scalar docs page that come from the contract.
- OpenTelemetry traces, metrics and logs over OTLP, with Probe Silence and Server Timing.
- One evlog Wide Event for each request, with head and tail sampling.
- A Middleware Chain with CORS and CSRF on one Allowed Origin.
- Admission Control, and a Bulkhead for the Probes.
- A Circuit Breaker for outbound dependencies. No dependency uses it yet.
- Three failure classes with fixed status codes and log levels.
- Agent discovery: an Agent Guide at `/llms.txt`, `/robots.txt` with Content Signals, an RFC 9727 API Catalog, and RFC 8288 `Link` headers on each response.
- A Security Contact at `/.well-known/security.txt` (RFC 9116) that the operator sets in config.

`apps/hono` is the **legacy app**. We will remove it when `apps/effect` has its features. The main features are below. The full list is in [`apps/effect/README.md`, TODO 1](apps/effect/README.md#todo-1).

- Better Auth session auth at `/api/auth/**`, with PostgreSQL and Drizzle.
- The Better Auth rate limit.
- `llms` docs routes that give agents the API documents as Markdown, with next-step links.

### Engineering system

- **Quality gates on each PR**: lint, typecheck, `typerange`, Vitest example and property tests with a 90% per-file coverage gate, Fallow checks (boundaries, dead code, duplication, complexity), everystate Spec Checks of the TLA+ Design Specs, gitleaks, zizmor, CodeQL and an SCA gate.
- **On-demand checks**: Stryker mutation tests (advisory), OWASP ZAP DAST scans, and k6 load profiles (smoke, load, stress, spike, breakpoint) with p95, p99 and failure-rate budgets in `packages/load`.
- **Local observability**: Maple Local, one binary on `127.0.0.1:4318` (`bun maple:start`), that agents query with the `maple` CLI. See [`docs/observability.md`](docs/observability.md).
- **Agent support**: `AGENTS.md`, glossaries, ADRs, project skills, and vendored library source in `repos/`.
- **Releases**: Changesets.

## Business rules

This repo has no business domain. Its business rules are the architecture rules. Each link gives the full rule.

1. Features do not import each other. The Bulletproof zones are enforced. ([ADR-0004](docs/adr/0004-follow-the-default-bulletproof-boundaries.md))
2. Each action has one contract and one handler. Each surface is a projection of the contract: HTTP today, CLI and MCP later. OpenAPI is output, never input. ([ADR-0006](docs/adr/0006-one-capability-contract-feeds-http-cli-and-mcp.md))
3. Each failure is a Refusal, an Infrastructure Fault or a Defect. Each class has its own status code range and log level. ([ADR-0007](docs/adr/0007-failures-have-three-classes.md))
4. Outbound calls obey the resilience policy: timeouts, Outcome Unknown and Circuit Breakers. Admission Control limits the inbound requests. ([ADR-0009](docs/adr/0009-resilience-policy.md))
5. Agent-facing responses (the `llms` pages and refusals) link to the next valid action. ([ADR-0008](docs/adr/0008-agent-facing-responses-link-to-the-next-step.md))
6. Apps run TypeScript natively, with erasable syntax only. There is no build step. Node is the main runtime and Bun is also supported. ([ADR-0003](docs/adr/0003-apps-run-typescript-natively-on-node.md))
7. Unit tests test only pure module logic and API routes, with a 90% per-file coverage gate. A fix for a reproduced bug starts with a failing regression test. ([ADR-0001](docs/adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md))
8. New features go in `apps/effect` only. Do not add features to `apps/hono`. ([`apps/effect/README.md`, TODO 1](apps/effect/README.md#todo-1))

## Non-goals

- A frontend or UI app.
- A sample business domain (todo or CRUD demos) only to show the stack.
- A deploy target or infrastructure as code (Dockerfile, Kubernetes, cloud config). Users add their own.
- Support for runtimes other than Node and Bun, or for databases other than PostgreSQL.
- An npm library or framework release. The product is a repo that you fork, not a dependency.
- A second framework example after we remove `apps/hono`.

A mastra AI agent example (`apps/effect/README.md`, TODO 2) is in scope. It is not a non-goal.

## Success metrics

### Maintainer

- **Fork to running:** a new project goes from fork to its first deployed screen in 1 working day or less, with `/getting-started`.
- **Freshness:** the maintainer runs `/bump-deps` and `bun bump:skills` at least once each month, and releases at least once each quarter.

### Open source

- GitHub stars, forks, and issues that outside users open go up over time. These metrics are directional only. They do not set priorities.

### Quality gates

Each PR passes the quality gates in [Engineering system](#engineering-system). The k6 smoke runs stay in their budgets (`packages/load/src/shared/profiles.ts`) when we run them.

### Product outcomes

- **Agent autonomy**: 80% or more of `ready-for-agent` issues go to a merged PR with no human commits on that PR and the number of lint suppressions does not increase between releases.
- **Time to a feature**: a fork gets a new feature with a green CI in less than one day.
- **Hono parity (milestone)**: every item in `apps/effect/README.md` TODO 1 is done, and `apps/hono` is removed.
