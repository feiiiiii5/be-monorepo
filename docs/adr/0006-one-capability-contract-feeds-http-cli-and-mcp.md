---
status: accepted
---

# One capability contract feeds HTTP, CLI and MCP

If `apps/effect` adds a CLI or an MCP server, each surface could get its own handlers and schemas, and the definitions of one action would drift. We decide that one schema-typed contract and one handler serve each surface.

- Each `src/features/<name>/api.ts` owns the contract of its feature: endpoints, payloads, success schemas and error schemas. It holds no handler and imports no transport code.
- `src/app/` binds one handler to each operation, and projects the contract onto each surface (`http.ts` and `mcp.ts` today; CLI is planned). A projection decodes input, calls the handler and encodes the result. It adds no behaviour.
- An action that is not in the contract is on no surface. A rule change is one change to the handler.
- OpenAPI is output, never input. No surface reads the OpenAPI document. All surfaces read the schemas of the contract.

The surfaces stay in `src/app/`, so the zone rules of [ADR-0004](./0004-follow-the-default-bulletproof-boundaries.md) keep their meaning.

## MCP tools

- Name a tool after its contract operation. Add the group as a prefix when names can clash (`healthReady`).
- Take the description from the schema annotations. Do not write a second one.
- Expose only the actions that HTTP exposes.
- Keep code mode out of the default tool list. The client opts in.

## References

- [One capability, every surface](https://ratstack.sh/lore/one-capability-every-surface)
- [One schema, three surfaces](https://ratstack.sh/lore/one-schema-three-surfaces)
- [MCP is another surface](https://ratstack.sh/lore/mcp-is-another-surface)
- [An MCP your users want](https://ratstack.sh/lore/an-mcp-your-users-want)
