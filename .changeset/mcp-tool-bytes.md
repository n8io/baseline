---
"@n8io/baseline-mcp": minor
"app": patch
---

`mcpToolsBudgetCheck` takes `toolBytes`, a budget by tool name for the few tools that need more than 800 bytes in `tools/list`. `test/integration/mcp-budget.test.ts` has an empty one to fill (#1299).
