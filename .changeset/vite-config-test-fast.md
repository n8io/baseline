---
"app": patch
---

`vite.config.test.ts` starts only the plugin it tests, so it no longer times out on a busy CI runner.
