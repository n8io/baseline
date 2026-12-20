---
"app": patch
---

`pnpm piece-remove ui` run again no longer appends a second `import.meta.main` serve block to `src/server.ts`. Biome wraps the first block's call across lines, so the check that skips it now allows the wrap. Nothing for a Project to apply.
