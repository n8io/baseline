---
"app": minor
---

Errors in the page reach Sentry when `SENTRY_DSN` is set (#1218), through `/error-reports` on the Server. `browserClients` in `src/server.ts` now holds what the Server does for each client in the page: its settings, CSP sources and route. It replaces the separate blocks for each and the `*-client-settings-context.ts` files. `src/ui/entry.client.tsx` stays when the `feature-flags` piece goes.
