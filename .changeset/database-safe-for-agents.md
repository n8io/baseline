---
"app": minor
---

Database work is safer for agents: compose creates a read-only `agent_readonly` Postgres role for diagnosis, `pnpm migration-lint` (run in CI) fails a new migration that locks or rewrites a live table, `docs/schema.md` is generated from the tables (`pnpm schema-doc`) and kept current by a test, and `docs/agents/deploy.md` gains a backup and tested-restore section. Run `pnpm dev:reset` once to get the role on an existing local volume.
