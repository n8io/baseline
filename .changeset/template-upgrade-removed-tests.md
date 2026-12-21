---
"app": patch
---

`pnpm template-upgrade` now prints a `## Removed tests` section naming each Template test the upgrade leaves with fewer `expect(` calls, or deletes, so you paste it into the upgrade's pull request body instead of `tests-weakened` failing it. The check itself is unchanged. A Project gets this with `pnpm template-upgrade`.
