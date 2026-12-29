---
"@n8io/baseline-shared": minor
"@n8io/baseline-cli": major
"@n8io/baseline-mcp": major
"app": major
---

The CLI, the MCP and the Template now read an OpenAPI document with one reader, `sharedOpenapiOperationsRead`, `sharedOpenapiInputRead` and `sharedOpenapiRefFollow` in `@n8io/baseline-shared`, so they agree on an operation's parameters and body media. An operation's parameter replaces the path item's one with the same `in` and name, and the body's type is its JSON one, else its first.

`McpTool.operation` now also carries `bodyMedia`, `bodyWhole` and `query`, so a tool call no longer reads the document again. Code that builds an `McpTool` adds the three fields. The Template drops `src/mcp-open-operation.ts`, and `mcpOpenCallRun` no longer takes `document`.

The CLI now throws on a `$ref` that points outside the document, at nothing or in a cycle, where it used to read an empty schema, and no longer stops after 20 hops.
