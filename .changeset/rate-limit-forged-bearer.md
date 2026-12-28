---
"app": patch
---

A refused bearer check counts against its IP's rate limit on `/api/v1` and `/mcp`, so a flood of bad tokens or refused callers gets a 429 before the token is checked. A valid token that lacks a scope (403) does not count.
