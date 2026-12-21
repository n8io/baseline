---
"app": patch
---

The MCP checks its own audience in the token's `aud` claim whatever `audienceClaim` the API uses, so a Project can switch the API to `client_id` and valid MCP tokens still pass (`mcpOpenAuthnOptionsCreate`). A MCP that exposes no write, the Template's default, advertises no scopes (`mcpOpenScopesCreate`), so a client asks an external issuer for none of the write scopes, and runs every tool as an Actor with no scopes (`readOnly` on `mcpOpenRoutesCreate`). To expose a write, list its `operationId` in `mcpWrites` in `src/server.ts`. A Project gets this with `pnpm template-upgrade`.
