# HTTP API

## Source folders

The app follows the default Bulletproof boundaries. See [ADR-0004](../../../docs/adr/0004-follow-the-default-bulletproof-boundaries.md).

- `src/features/health/` owns the probe definitions, schemas, typed errors, and health service.
- `src/features/discovery/` owns the agent discovery contract (`/llms.txt`, `/robots.txt`, `/.well-known/api-catalog`) and the pure functions that write those documents and the `Link` header.
- `src/app/` combines the API groups, binds their handlers, and composes the middleware and runtime layers. It supplies the probe definitions to the server's probe policy factory.
- `src/server/` owns HTTP middleware and observability. It imports no feature code.
- `src/shared/` owns common configuration and package metadata.
- Test split (`vitest.config.ts`): `src/**` for pure modules, `tests/**` for endpoints.

## Conventions

- **A rejection is a response, not a failure.** The csrf 403 and timeout 504 are returned. A failure would add an error type to `app` and both entrypoints.
- **Per-request state is a `Context.Reference`, not a `Context.Service`.** The default value makes it readable without a requirement on every caller and test.
- **A handler can set its own `Cache-Control`.** `secureHeaders` sets `no-cache` only when the response has no `Cache-Control`. The discovery routes use this to let caches keep them.
- **Response headers are set with `Effect.map`, which runs only on success.** Every response made on purpose is a success value, so the 404, the csrf 403 and the timeout 504 all carry the headers. A true failure carries none.

## MCP Health Surface

Connect an MCP client to `/mcp` over Streamable HTTP. Use protocol version
`2026-07-28`. Clients with only earlier protocol versions cannot connect.
The server does not keep a session between requests.

The MCP Health Surface provides three read-only tools: `healthStartup`,
`healthLive`, and `healthReady`. These tools take no arguments. They return the
same Health Report as the HTTP Probes. If a Readiness Probe fails, the tool
returns that report in a tool error. The HTTP Probe uses status 503.

A browser can send the MCP request headers from the Allowed Origin. The server
rejects an MCP POST larger than 16 KiB with status 413. The Agent Guide lists
`/mcp` as a transport link, like the OpenAPI document. The Health contract
defines the operations on both surfaces.
