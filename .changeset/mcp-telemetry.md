---
"@n8io/baseline-mcp": minor
---

Add `mcpTelemetryRequestRun`, `mcpTelemetryAttributes` and `mcpTelemetryValues`: one SERVER span per MCP request in the OpenTelemetry MCP convention, with `error.type` on a failure and the trace continued from `params._meta`.
