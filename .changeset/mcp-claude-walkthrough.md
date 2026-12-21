---
"app": patch
---

The MCP piece's docs gain a "Connect Claude" checklist for adding `/mcp` as a custom MCP server in Claude against an external issuer: client registration, callback URLs, the `aud` claim, scopes and who may sign in, with a Clerk example. The setup prompt in `docs/getting-started.md` now asks where the Project runs and who may sign in, picks a production sign-in provider up front, asks whether Claude may only read, and tells the agent to work around a Template gap instead of stopping. A Project gets this with `pnpm template-upgrade`.
