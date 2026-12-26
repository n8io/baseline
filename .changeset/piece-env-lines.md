---
"app": patch
---

`pnpm piece-remove` takes a piece's variables out of every env file (#1218). Before, a `SENTRY_DSN`, `OPENPANEL_*`, `LAUNCHDARKLY_*` or `FLIPT_*` line a Project had added to `.env.development` or `.env.test` stayed behind and then broke the env load.
