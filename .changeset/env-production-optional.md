---
"app": patch
---

`env-files.test.ts` takes `NAME=infisical(allowMissing=true)` in `.env.production`, for an optional secret the Infisical project may not have (#1218). An optional reference needs no line in `.env.test` any more, unless it is a number or another type a URL does not fit. A `VITE_` variable in `.env.production` now fails with its own test, because the build would write the reference itself into the page.
