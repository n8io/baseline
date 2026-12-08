---
"app": patch
---

A drizzle-kit bump no longer needs a human: `pnpm codegen` and CI run `drizzle-kit up` first (CI keeps the upgrade in the runner, uncommitted), and the migrations-match-tables check ignores `snapshot.json`.
