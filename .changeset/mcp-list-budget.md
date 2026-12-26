---
"@n8io/baseline-mcp": major
"app": minor
---

The MCP budget holds each tool to 800 bytes and no longer the whole `tools/list` to 6000, which a real API outgrows (#1220). `mcpBudget.toolsBytes` is gone; pass `mcpToolsBudgetCheck(tools, { toolsBytes })` to set a total. A Project now has `test/integration/mcp-budget.test.ts`, which checks its own tools.
