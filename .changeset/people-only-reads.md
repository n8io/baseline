---
"app": minor
---

A read meant only for people no longer fails `pnpm api-smoke` (#1215). Mark its route with OpenAPI's role list, `security: [{ bearer: ["user"] }]`, and the check passes only when the read refuses its machine client with 403.
