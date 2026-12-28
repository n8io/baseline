---
"app": patch
---

A request with a missing or invalid bearer token counts against its IP's rate limit on `/api/v1` and `/mcp`, so a flood of bad tokens gets a 429 before the token is checked. A valid token that lacks a scope (403) does not count.
