---
"@n8io/baseline-mcp": major
---

`mcpToolsCreate` now throws a `TypeError` when a path parameter, a query parameter and a body field share a name, because one of the values would never be sent: a path and a query parameter with the same name, or a query parameter named `body` beside a whole body. Before, these collapsed into one property. The MCP also exposes an `options` operation as a read tool, as the CLI does. A body is offered only for `patch`, `post`, `put` and `query`, since the other methods send their arguments in the query, and a body that is not JSON cannot be sent as JSON, so the tool offers none. A Project whose OpenAPI document has a shared name must rename one of them.
