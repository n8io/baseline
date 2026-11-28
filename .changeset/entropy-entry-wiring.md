---
"app": patch
---

The API's two public paths (`/api/v1/openapi.json`, `/api/v1/docs`) are named once in `src/api-paths.ts`, and the Server's and the Worker's startup check (log fatal, exit 1 when `connectionsOpen` throws) is one `connectionsBootOpen` in `src/connections.ts`. No behaviour changes. Merge note: a Project that edited the `.catch` in `src/server.ts` or `src/worker.ts` resolves the upgrade conflict by moving its edit into `connectionsBootOpen`.
