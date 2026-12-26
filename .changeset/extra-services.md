---
"app": minor
---

A Project can add its own services to `compose.yaml`. A linked worktree gives each `<NAME>_HOST_PORT` in `.env.schema` a port of its own, also for a service added after the worktree was made. A service with `profiles: [integration]` starts with `pnpm test:integration`, on your machine and in CI (#1219).
