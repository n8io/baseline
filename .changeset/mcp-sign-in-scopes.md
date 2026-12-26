---
"app": patch
---

The MCP advertises only the scopes listed in `mcpScopes` in `src/server.ts` (#1248), never every scope of the API. A client asks its issuer for each advertised scope, and an issuer that does not define one refused the sign-in. A Project that lists writes in `mcpWrites` adds the scopes they need to `mcpScopes`.
