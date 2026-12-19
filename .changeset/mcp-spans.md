---
"app": minor
---

Trace each MCP request as a span named `{mcp.method.name} {tool}` with the OpenTelemetry MCP attributes; an in-process API call a tool makes is a child span, so its route no longer names the MCP span.
