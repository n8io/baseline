---
"@n8io/baseline-mcp": major
---

`mcpToolsCreate` now throws a `TypeError` when a path parameter and a query parameter share a name, because one of the two values would never be sent. Before, the two collapsed into one property. The MCP also exposes an `options` operation as a read tool, as the CLI does, and it offers no body input for a body that is not JSON, since such a body cannot be sent as JSON. A Project whose OpenAPI document has a shared path and query name must rename one of them.
