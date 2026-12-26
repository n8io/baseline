---
"app": minor
---

An error in the page reaches the Server at `/error-reports` (#1218), which logs it without private details, so any log platform has it, and sends it to Sentry when `SENTRY_DSN` is set. Each page loads a client of 27 KB gzipped for it, after its first script. `browserClients` in `src/server.ts` now holds what the Server does for each client in the page: its settings, CSP sources and route. It replaces the separate blocks for each and the `*-client-settings-context.ts` files. `src/ui/entry.client.tsx` stays when the `feature-flags` piece goes.
