---
"app": minor
---

The api-smoke integration test now fails when the production build boots or any call answers too slowly. `docker compose up` in `pnpm dev` and the integration services waits at most 120 s. New `docs/agents/debugging.md` covers the debugging loop, tracing your own agent run into the local collector and read-only Sentry access.
