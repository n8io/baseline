---
"app": patch
---

`pnpm dev` starts on hono 5. react-router-hono-server imports the `hono/cloudflare-workers`, `hono/bun` and `hono/deno` adapters that hono 5 dropped, and Vite failed every request on them; `vite.config.ts` now stubs those imports, which this Node runtime never calls.
