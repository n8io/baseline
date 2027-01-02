---
"app": minor
---

`pnpm template-upgrade` no longer conflicts in what bots and generators write: a dependency range Dependabot moved stays, or takes the release's when that is higher, the overrides `security-fix.yml` added stay, and `src/env.d.ts` is left for `pnpm check` to write.
