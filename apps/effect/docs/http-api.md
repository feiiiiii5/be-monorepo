# HTTP API

## Source folders

The app follows the default Bulletproof boundaries. See [ADR-0004](../../../docs/adr/0004-follow-the-default-bulletproof-boundaries.md).

- `src/features/health/` owns the probe definitions, schemas, typed errors, and health service.
- `src/features/discovery/` owns the agent discovery contract (`/llms.txt`, `/robots.txt`, `/.well-known/api-catalog`, `/.well-known/security.txt`) and the pure functions that write those documents and the `Link` header.
- `src/app/` combines the API groups, binds their handlers, and composes the middleware and runtime layers. It supplies the probe definitions to the server's probe policy factory.
- `src/server/` owns HTTP middleware and observability. It imports no feature code.
- `src/shared/` owns common configuration and package metadata.
- Test split (`vitest.config.ts`): `src/**` for pure modules, `tests/**` for endpoints.

## Conventions

- **A rejection is a response, not a failure.** The csrf 403 and timeout 504 are returned. A failure would add an error type to `app` and both entrypoints.
- **Per-request state is a `Context.Reference`, not a `Context.Service`.** The default value makes it readable without a requirement on every caller and test.
- **A handler can set its own `Cache-Control`.** `secureHeaders` sets `no-cache` only when the response has no `Cache-Control`. The discovery routes use this to let caches keep them.
- **Response headers are set with `Effect.map`, which runs only on success.** Every response made on purpose is a success value, so the 404, the csrf 403 and the timeout 504 all carry the headers. A true failure carries none.

## Security Contact

`/.well-known/security.txt` (RFC 9116) comes from config. There is no default contact, because a fork would then send its reports to the wrong person.

- `SECURITY_CONTACT`: a `mailto:`, `tel:` or `https://` URI. When it is not set, the route answers `404`.
- `SECURITY_EXPIRES`: an ISO 8601 date, less than one year ahead. It is mandatory when `SECURITY_CONTACT` is set: without it, the app does not start. Examine the contact again before you move the date.
- `SECURITY_POLICY`: optional. The URI of the disclosure policy.
