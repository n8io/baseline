# @n8io/baseline-mcp

## 3.0.0

### Major Changes

- 32db5c2: **Breaking:** MCP auth rules now refuse an `http:` resource or issuer URL unless its host is loopback (`localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`). Before this, plain http was accepted for any host. A Project whose `APP_URL` is http on a non-loopback host now fails to boot. Change `APP_URL`, and any http issuer URL, to https, or use a loopback host for local http.
- c058475: `mcpToolsCreate` now throws a `TypeError` when a path parameter, a query parameter and a body field share a name, because one of the values would never be sent: a path and a query parameter with the same name, or a query parameter named `body` beside a whole body. Before, these collapsed into one property. The MCP also exposes an `options` operation as a read tool, as the CLI does. A body is offered only for `patch`, `post`, `put` and `query`, since the other methods send their arguments in the query, and a body that is not JSON cannot be sent as JSON, so the tool offers none. A Project whose OpenAPI document has a shared name must rename one of them.
- 4361267: The CLI, the MCP and the Template now read an OpenAPI document with one reader, `sharedOpenapiOperationsRead`, `sharedOpenapiInputRead` and `sharedOpenapiRefFollow` in `@n8io/baseline-shared`, so they agree on an operation's parameters and body media. An operation's parameter replaces the path item's one with the same `in` and name, and the body's type is its JSON one, else its first.

  `McpTool.operation` now also carries `bodyMedia`, `bodyWhole` and `query`, so a tool call no longer reads the document again. Code that builds an `McpTool` adds the three fields. The Template drops `src/mcp-open-operation.ts`, and `mcpOpenCallRun` no longer takes `document`.

  The CLI now throws on a `$ref` that points outside the document, at nothing or in a cycle, where it used to read an empty schema, and no longer stops after 20 hops.

### Patch Changes

- f76b921: The tools read the rule for which methods send a body from `@n8io/baseline-shared`, so they match the CLI. Their inputs do not change.
- 6cb1430: `mcpToolsCreate` no longer puts header or cookie parameters, such as `If-Match`, in a tool's input: a call sent them in the body or query, never as a header. It also lists each `required` name once, and no longer reports a clash for a parameter named like a built-in object key, such as `toString`.
- Updated dependencies [8aa967e]
- Updated dependencies [c7a9029]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0
  - @n8io/baseline-telemetry@2.2.2

## 2.1.0

### Minor Changes

- 4413964: `mcpToolsBudgetCheck` takes `toolBytes`, a budget by tool name for the few tools that need more than 800 bytes in `tools/list`. `test/integration/mcp-budget.test.ts` has an empty one to fill (#1299).

## 2.0.0

### Major Changes

- 9bc56e9: The MCP budget holds each tool to 800 bytes and no longer the whole `tools/list` to 6000, which a real API outgrows (#1220). `mcpBudget.toolsBytes` is gone; pass `mcpToolsBudgetCheck(tools, { toolsBytes })` to set a total. A Project now has `test/integration/mcp-budget.test.ts`, which checks its own tools.

### Minor Changes

- aac175d: A person the app's `actorLookup` turns away gets the app's own answer: `authnServerRoutesCreate` takes `refusedRespond(c, { reason, returnTo })`, and shows the sign-in failed page (403) without it. The sign-in leaves no cookies. The API answers 403 `AuthnRefused` and the MCP 403 `access_denied`, because signing in again would not help (#1215).

### Patch Changes

- Updated dependencies [887d2bd]
- Updated dependencies [aac175d]
  - @n8io/baseline-authn@10.2.0

## 1.2.0

### Minor Changes

- bbc8731: A Project can tell Claude what its MCP server is. `mcpOpenRoutesCreate` takes an optional `about: { title, description, instructions }`: `initialize` then answers `serverInfo.title`, `serverInfo.description` and the top-level `instructions`, and the protected-resource metadata carries `resource_name` (RFC 9728). `McpAuthRules` gains an optional `resourceName` for it. With no `about`, the answers are the same as before.

## 1.1.0

### Minor Changes

- d6163cb: `mcpResultCompact` takes an optional `narrow` text for the cut marker, so a tool that has no `limit` or cursor does not tell a model to pass them. Left out, the marker says what it said before.

## 1.0.0

### Major Changes

- 6a49f08: Add the MCP contract types: a tool, the read-only policy and the auth rules.

### Minor Changes

- e857cc2: Add the MCP's own auth: `mcpAuthMiddlewareCreate` (401 challenge with `resource_metadata`, 403 `insufficient_scope`, tokens for another audience refused), `mcpAuthMetadataCreate` and `mcpAuthMetadataPath` for the RFC 9728 protected-resource metadata.
- 3eb8a28: Add `mcpTelemetryRequestRun`, `mcpTelemetryAttributes` and `mcpTelemetryValues`: one SERVER span per MCP request in the OpenTelemetry MCP convention, with `error.type` on a failure and the trace continued from `params._meta`.
- 1314e93: Make the server cheap for a model to read: one-sentence descriptions, schemas without `pattern`, `default`, `examples` and `title`, no `annotations.title` (breaking: `McpToolAnnotations` loses `title`), and `mcpBudget`, `mcpToolsBudgetCheck`, `mcpResultCompact` and `mcpToolListed` for the byte budgets, result cutting and the listed shape.
- bfcde75: Add `mcpToolsCreate`, which builds read-only tools from an OpenAPI document, with writes opt-in by `operationId`.

### Patch Changes

- 33def86: Add the request diagram to the README and say that the Template's `mcp` piece now serves the tools.
- 9de56d2: The request span reads `params._meta` with the same object check the schema code uses, so there is one copy of it; behavior is unchanged.
- Updated dependencies [e857cc2]
- Updated dependencies [90e84f7]
- Updated dependencies [3eb8a28]
  - @n8io/baseline-authn@10.1.0
  - @n8io/baseline-telemetry@2.2.0
