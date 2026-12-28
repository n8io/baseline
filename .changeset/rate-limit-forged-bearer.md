---
"app": patch
---

A request whose bearer token is refused counts against its IP's rate limit, on `/api/v1` and `/mcp`, so a flood of forged tokens gets a 429 before the token is checked.
