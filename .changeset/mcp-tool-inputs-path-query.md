---
"@n8io/baseline-mcp": patch
---

`mcpToolsCreate` no longer puts header or cookie parameters, such as `If-Match`, in a tool's input: a call sent them in the body or query, never as a header. It also lists each `required` name once, and no longer reports a clash for a parameter named like a built-in object key, such as `toString`.
