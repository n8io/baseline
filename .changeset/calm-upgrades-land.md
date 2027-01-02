---
"app": minor
---

`pnpm template-upgrade` no longer conflicts in dependency ranges, automatic overrides and generated types: a dependency range Dependabot moved stays, or takes the release's when that is higher, the overrides `security-fix.yml` added stay, and `src/env.d.ts` is left for `pnpm check` to write.
