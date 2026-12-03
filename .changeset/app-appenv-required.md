---
"app": major
---

`APP_ENV` has no default now: a Server started with it unset fails at boot naming `APP_ENV`, and boot refuses the committed dev `AUTHN_SECRET` unless `APP_ENV` is development or test. `pnpm dev`, `pnpm migrate`, `pnpm seed`, `pnpm blocked-keys` and `pnpm api-smoke` set `APP_ENV=development` themselves; anything else that starts the app (a deploy, a script, a CI step) must set `APP_ENV`.
