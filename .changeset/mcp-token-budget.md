---
"@n8io/baseline-mcp": minor
---

Make the server cheap for a model to read: one-sentence descriptions, schemas without `pattern`, `default`, `examples` and `title`, no `annotations.title` (breaking: `McpToolAnnotations` loses `title`), and `mcpBudget`, `mcpToolsBudgetCheck`, `mcpResultCompact` and `mcpToolListed` for the byte budgets, result cutting and the listed shape.
