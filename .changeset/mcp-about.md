---
"@n8io/baseline-mcp": minor
"app": minor
---

A Project can tell Claude what its MCP server is. `mcpOpenRoutesCreate` takes an optional `about: { title, description, instructions }`: `initialize` then answers `serverInfo.title`, `serverInfo.description` and the top-level `instructions`, and the protected-resource metadata carries `resource_name` (RFC 9728). `McpAuthRules` gains an optional `resourceName` for it. With no `about`, the answers are the same as before.
