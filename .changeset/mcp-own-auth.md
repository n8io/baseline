---
"@n8io/baseline-mcp": minor
---

Add the MCP's own auth: `mcpAuthMiddlewareCreate` (401 challenge with `resource_metadata`, 403 `insufficient_scope`, tokens for another audience refused), `mcpAuthMetadataCreate` and `mcpAuthMetadataPath` for the RFC 9728 protected-resource metadata.
