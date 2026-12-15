# Well-known URIs

Research date: 2026-12-15. This note records findings and recommendations. It is not an accepted ADR. Update, same date: `security.txt` was added after this note, see [the HTTP API doc](../../apps/effect/docs/http-api.md#security-contact). The statements about the app describe the state before that change.

## Recommendation

`apps/effect` already serves the most useful one for an API: `/.well-known/api-catalog`.

| URI suffix | IANA status | Decision | Trigger or state |
| --- | --- | --- | --- |
| `api-catalog` | permanent | **Keep** | Done in #152 |
| `security.txt` | permanent | **Added** | Set the contact in config for each service |
| `oauth-protected-resource` | permanent | **Add later** | An MCP server, or an API, that accepts OAuth access tokens |
| `oauth-authorization-server`, `openid-configuration` | permanent | **Add later** | This app issues OAuth tokens |
| `ai-catalog.json` (MCP Server Cards) | not registered | **Wait** | An MCP server exists and AI Catalog 1.0 is final |
| `agent-card.json` (A2A) | permanent | **Wait** | The mastra agent (TODO 2) speaks A2A |
| `agent-skills` | not registered | **Skip for now** | The draft is stable and we have skills for API callers |
| `change-password`, `webauthn`, `assetlinks.json` | see registry | **Skip** | They need a web page, passkeys or a mobile app |

The IANA statuses are from the [registry](https://www.iana.org/assignments/well-known-uris/well-known-uris.xhtml) as downloaded on the research date.

## What a well-known URI is

- It is a URI whose path starts with `/.well-known/` at the root of an origin. `/foo/.well-known/example` is not one. The purpose is to find metadata about an origin before a client makes other requests, without path collisions. ([RFC 8615, sections 1 and 3](https://www.rfc-editor.org/rfc/rfc8615.html#section-3))
- The RFC defines only the prefix. Each suffix has its own specification for format, media type and scope. Applications must register new suffixes with IANA. ([RFC 8615, section 3](https://www.rfc-editor.org/rfc/rfc8615.html#section-3))
- There is no index: a client must not expect a resource at `/.well-known/` itself. ([RFC 8615, section 3](https://www.rfc-editor.org/rfc/rfc8615.html#section-3))
- These paths speak for the full origin, so control who can write to them. The metadata of one host must not be applied to other hosts without care. ([RFC 8615, section 4](https://www.rfc-editor.org/rfc/rfc8615.html#section-4))

A document is useful only if a client reads it. Do not add one because a suffix exists.

## `api-catalog`: keep

I sent requests to the app handler. The results obey the main requirements of [RFC 9727](https://www.rfc-editor.org/rfc/rfc9727.html):

- `GET` returns `200`, `application/linkset+json` and the RFC 9727 profile (section 4.2).
- `HEAD` returns `200` and a `Link` header with `rel="api-catalog"` (section 2).
- The `anchor` is the API, with `service-desc`, `service-doc` and `status` links, as in Appendix A.1.

One small test gap: the `HEAD` test in [`discovery.test.ts`](../../apps/effect/tests/discovery.test.ts) does not check the `Link` header, which section 2 requires.

If a product has many APIs on many hosts, section 5.1 recommends one canonical catalog, with redirects to it from the other hosts.

## `security.txt`: add next

It tells a security researcher where to send a report. `GET /.well-known/security.txt` returns `404` today.

Why it fits: security is one of the hard parts in [product.md](../../product.md), it needs no auth or database, and the file applies only to the exact host that serves it ([RFC 9116, section 3.1](https://www.rfc-editor.org/rfc/rfc9116.html#section-3.1)). Thus each deployed service needs its own file. The benefit starts only when a service is deployed on a public host.

Do this first: [`SECURITY.md`](../../.github/SECURITY.md) tells reporters to use "a private channel to the Application lead", but names no channel. The GitHub API reports that private vulnerability reporting is off for this repo ([endpoint](https://api.github.com/repos/rifandani/be-monorepo/private-vulnerability-reporting)). Without a channel, `Contact` has no good value.

Rules from [RFC 9116](https://www.rfc-editor.org/rfc/rfc9116.html):

- `Contact` (one or more) and `Expires` (exactly one) are mandatory. `Contact` is a URI, for example `mailto:` or `https://` (sections 2.5.3 and 2.5.5).
- `Expires` should be less than one year in the future (section 2.5.5).
- The media type is `text/plain` with `charset=utf-8`, over HTTPS (section 3).

Design points for this repo (my recommendations):

- **Read `Contact` and `Expires` from config. Give them no default.** This repo is a template. A fixed contact would send the reports about each fork to the upstream maintainer. When they are not set, return `404`.
- **Do not calculate `Expires` at startup.** A date that always moves forward hides an old contact, and the field exists to show that.
- Make `Canonical` from `APP_URL`. Let `Policy` be optional.
- Put it in the `discovery` feature, next to `robots.txt`. The cost is small: one endpoint, one pure function, two or three config values and tests.

## OAuth metadata: add with MCP, not with session auth

- The MCP authorization specification (2026-07-28) says that MCP servers must implement RFC 9728 Protected Resource Metadata. A server gives its location in the `WWW-Authenticate` header of a `401`, or serves it at the well-known URI. Clients must support both. ([MCP authorization server discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery.md))
- For the authorization server, clients try `oauth-authorization-server` and `openid-configuration` ([same page](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery.md)).
- The plan in [`apps/effect/README.md`, TODO 1](../../apps/effect/README.md#todo-1) is Better Auth with email, password and the `bearer` plugin. That is session auth. It has no OAuth authorization server, so these documents would describe nothing.
- If we add the Better Auth `mcp` plugin, it supplies both documents ([docs](https://better-auth.com/docs/plugins/mcp)). **Trap:** Better Auth is mounted at `/api/auth/**`, but these paths start at the origin root. The Better Auth docs say to add a route for each path outside the auth base path ([docs](https://better-auth.com/docs/plugins/oauth-provider)).
- For an issuer with a path, such as `https://host/api/auth`, the RFC 8414 location is `/.well-known/oauth-authorization-server/api/auth`, not `/api/auth/.well-known/...` ([RFC 8414, section 3.1](https://www.rfc-editor.org/rfc/rfc8414.html#section-3.1)).
- `jwks.json` is not a registered suffix. Clients find the keys through `jwks_uri` in the metadata. Better Auth serves them at `/api/auth/jwks` ([docs](https://better-auth.com/docs/plugins/jwt)).

## MCP discovery: wait

[ADR-0006](../adr/0006-one-capability-contract-feeds-http-cli-and-mcp.md) plans an MCP surface, so this is relevant later.

- Many articles name `/.well-known/mcp` or `/.well-known/mcp/server-card.json`. Those paths are out of date. SEP-2127 was merged on 2026-10-06 and is Final, on the Extensions Track. A Server Card has the recommended location `<mcp-url>/server-card`, and the domain-level document is `/.well-known/ai-catalog.json`. ([SEP-2127](https://modelcontextprotocol.io/seps/2127-mcp-server-cards.md), [PR](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2127))
- The details are not stable. The extension repo still calls itself experimental ([README](https://github.com/modelcontextprotocol/experimental-ext-server-card)). AI Catalog is a v0.9 release candidate, "not the final v1.0 specification" ([README](https://github.com/Agent-Card/ai-catalog)). The extension examples use `specVersion` `1.0`, but the AI Catalog README tells implementations to use `0.9`.
- Server Cards are optional. A server without one works normally ([SEP-2127](https://modelcontextprotocol.io/seps/2127-mcp-server-cards.md)).

## A2A and Agent Skills: wait or skip

- An A2A server publishes an Agent Card at `/.well-known/agent-card.json` ([A2A discovery](https://github.com/a2aproject/A2A/blob/main/docs/topics/agent-discovery.md)). This app is an API, not an A2A agent. A card now would be false.
- Agent Skills discovery uses `/.well-known/agent-skills/index.json`. It is a draft, v0.2.0, and v0.2.0 renamed the path ([draft](https://github.com/cloudflare/agent-skills-discovery-rfc)). The skills in `.agents/skills` help agents change this repo. They do not help callers of the API. The Agent Guide at `/llms.txt` does that job.

## Skip

- `change-password` redirects to a page where a person changes a password ([W3C draft](https://w3c.github.io/webappsec-change-password-url/)). A UI is a non-goal in [product.md](../../product.md).
- `webauthn` and `assetlinks.json` support passkeys across related origins and links between sites and Android apps. This product has neither passkeys nor a mobile app.
- `acme-challenge` is for TLS certificates ([RFC 8555, section 8.3](https://www.rfc-editor.org/rfc/rfc8555.html#section-8.3)). The proxy or the platform of the deployment owns it, and a deploy target is a non-goal.

## Limit for browser clients

All responses use `Access-Control-Allow-Origin` with the one Allowed Origin, and `Cross-Origin-Resource-Policy: same-origin`. A web page on a different origin thus cannot read our well-known documents. Agents, CLIs and servers are not affected. Keep this as it is for now. Examine it again if a browser-based MCP client must read the OAuth metadata, because that change touches [the CORS decision](../../apps/effect/docs/adr/0003-cors-and-csrf-stay-separate-layers.md).

## Not verified

- How many real clients read `api-catalog` or `ai-catalog.json`. I found specifications, not usage data.
- The Better Auth `mcp` plugin in this repo. The statements come from its docs.
