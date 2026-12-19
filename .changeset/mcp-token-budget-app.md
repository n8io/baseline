---
"app": minor
---

Keep MCP tool results small: `null` fields are dropped, a result is cut at 12000 bytes with a marker, a list tool answers 20 items unless the client passes `limit`, and a test holds the Template's `tools/list` to its byte budget.
