# @n8io/baseline-mcp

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
