# Effect HTTP API

The Effect v4 HTTP API app. It answers three health probes, serves its own OpenAPI document, and exports what it observes about itself as OpenTelemetry traces, metrics and log records.

## Language

### Health

**Probe**: One of the three health routes, taken together as a kind. Declared once — its path segment, its endpoint id, and whether it is traced — because those three facts are read by three different modules and used to be written in five places. What a Probe answers is a Health Report; whether one call passed is a Probe Outcome. _Avoid_: healthcheck, endpoint

**Startup Probe**: The claim that the process has finished booting. Distinct from a Liveness Probe because a caller that reads it suspends the liveness clock until it passes, so a slow boot is not a wedged process. _Avoid_: boot check, warmup

**Liveness Probe**: The claim that the process is not wedged. Its failure means "restart me". _Avoid_: healthcheck, ping, heartbeat

**Readiness Probe**: The claim that the process can serve traffic. Its failure means "stop routing to me", never "restart me" — that difference is the reason it is not the Liveness Probe. _Avoid_: healthcheck, availability check

**Health Report**: What a probe answers with: an overall status plus the Checks behind it. The same shape on success and on failure, so which dependency broke is said in the body rather than inferred from a status code. _Avoid_: health status, health response

**Check**: One named condition a Readiness Probe evaluates — a dependency the app needs before it can serve. A Startup Probe and a Liveness Probe have none. _Avoid_: probe, healthcheck, test

### Signals

**Metric**: An aggregate this app records about itself and exports over OTLP — a counter or a histogram. Effect's `Metric` module, never the `Server-Timing` header. _Avoid_: metrics (plural, as a name), measurement, telemetry

**Server Timing**: The total time a response took, reported to its own caller in the `Server-Timing` response header. Client-facing and per-request, where a Metric is aggregate and exported — which is why it does not share the word. The total is the only entry: no handler in this app records a duration of its own. _Avoid_: metrics, timings

**Probe Outcome**: Whether one probe call passed or failed, counted as a Metric rather than traced or logged. Probes are called too often, and say the same thing too reliably, to be worth one event each. _Avoid_: probe result event, health event

**Wide Event**: The one log record for one unit of work, a request or a job. Context is added to it while the work runs, and it is emitted when the work ends. A Probe makes none (Probe Silence). _Avoid_: request log, access log, log line

**Probe Silence**: The rule that a probe call makes no event of its own — no Wide Event for any of the three, and no spans for the Startup Probe and the Liveness Probe. A deployment calls each one about once a second, and they answer the same thing, so an event each says nothing a Probe Outcome does not say better. The Readiness Probe keeps its span: it runs the Checks, so its span describes work. Which of the three that is, is declared on the Probe and not in the module that applies the rule. _Avoid_: probe filtering, log suppression

**Telemetry Backend**: The service that receives the traces, metrics and logs that this app exports over OTLP, and that people and agents query. One service for all three signals, so a log and its trace are in the same place. See [ADR-0011](../../docs/adr/0011-maple-is-the-telemetry-backend.md). _Avoid_: collector, LGTM, sink, Grafana

### Discovery

**Agent Guide**: The Markdown page at `/llms.txt` (llmstxt.org) that tells an agent what this API is, which operations it has and which actions come next. It is made from the `HttpApi` contract at startup, so it cannot name an operation that the contract does not have. See [ADR-0008](../../docs/adr/0008-agent-facing-responses-link-to-the-next-step.md). _Avoid_: llms page, AI docs

**API Catalog**: The RFC 9727 linkset at `/.well-known/api-catalog` that links the OpenAPI document, the reference page, the Agent Guide and the Readiness Probe. _Avoid_: service registry, manifest

**Discovery Links**: The RFC 8288 `Link` header that each response carries. It points to the Agent Guide, the OpenAPI document, the reference page and the API Catalog, so an agent finds them with one `HEAD` request. _Avoid_: hypermedia header

**Content Signal**: The line in `/robots.txt` that says what a crawler can do with the content: `search`, `ai-input` (grounding at answer time) and `ai-train`. It is a preference, not an access control. _Avoid_: AI policy, bot rule

### Security

**Security Contact**: The address to which a person reports a vulnerability in one deployed service, with the date after which nobody must trust it. The operator sets it in config, and the app publishes it at `/.well-known/security.txt` (RFC 9116). It has no default. _Avoid_: support contact, maintainer

**Allowed Origin**: The one origin this app trusts, derived from `APP_URL` by taking its origin — scheme, host and port, with no trailing slash, because that is what a browser puts in `Origin`. Two policies read it and neither owns it: CORS decides who may read a response, CSRF decides whose state-changing request is honoured. See [`apps/effect/docs/adr/0003`](./docs/adr/0003-cors-and-csrf-stay-separate-layers.md) for why those two stay separate. _Avoid_: allowed host, app url, base url

### Failures

The three failure classes. See [ADR-0007](../../docs/adr/0007-failures-have-three-classes.md).

**Refusal**: A failure because the request is not correct. Status 400–499, logged at `info`. The body tells the client the `location` and a `fix`. _Avoid_: client error, bad request (as a class name)

**Infrastructure Fault**: A failure because a dependency failed or the server stopped the request. Status 502, 503 or 504, logged at `warn`. The same request can succeed later. _Avoid_: server error, outage

**Outcome Unknown**: The result of an outbound call that did not answer in time: the remote action possibly occurred. It is one cause of an Infrastructure Fault (504), not a Refusal. See [ADR-0009](../../docs/adr/0009-resilience-policy.md). _Avoid_: failed, refused, timeout error

**Defect**: A failure because of a bug. Status 500, logged at `error`. The body never shows the defect message. _Avoid_: crash, exception

### Server

**Middleware Chain**: The fourteen global middleware this app wraps its router in, declared as one ordered tuple in `src/app/chain.ts` and folded once. The order is the whole of what it is: registration order is nesting order, and nesting decides what a response that never reaches the router carries out — a cors preflight leaves with no timings, a csrf 403 leaves with everything. Stated once because the count in prose drifted when it was not. _Avoid_: middleware stack, pipeline, the middlewares

**Admission Control**: The limit on the number of requests in flight. A request takes one slot when it arrives and gives it back when its handler ends. When no slot is free, the app sheds the request. See [ADR-0009](../../docs/adr/0009-resilience-policy.md#admission-control-bulkheads-and-backpressure). _Avoid_: rate limiting, throttling

**Bulkhead**: A separate set of slots for one kind of request, so that a full app does not stop it. The Probes have a Bulkhead. _Avoid_: pool, partition

**Capacity**: The number of slots of a Bulkhead: an integer that is more than 0. In code it is the branded type `Capacity`, which only a decode of config gives. See [ADR-0010](../../docs/adr/0010-refined-values-carry-a-brand.md). _Avoid_: limit, size

**Circuit Breaker**: A guard around one outbound dependency with a state: Closed, Open or Half-open. When it is Open, a call to the dependency fails immediately with `CircuitOpen` (`503` with `Retry-After`) and the app does not send it. See [ADR-0009](../../docs/adr/0009-resilience-policy.md#circuit-breakers-for-slow-dependencies). _Avoid_: fuse, kill switch

**Probe Call**: The one call that a Half-open Circuit Breaker sends to test the dependency. Not a health Probe. _Avoid_: trial request, canary

**Late Result**: The result of a call that a **Circuit Breaker** admitted before it opened, which arrives after it opened. _Avoid_: stale result

**Retry Owner**: The one layer of a call path that retries a failed outbound call. The other layers send each failure up without a retry. See [ADR-0009](../../docs/adr/0009-resilience-policy.md#one-retry-owner-for-each-call-path). _Avoid_: retrier, retry layer

**Shed**: To refuse a request because no slot is free: `503` with `Retry-After`, before the handler runs. A shed request is an Infrastructure Fault. _Avoid_: drop, reject (as the name of this act)
