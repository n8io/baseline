---
"app": minor
---

Add the `no-swallowed-catch` lint rule, which bans `.catch(() => undefined)` and its look-alikes unless a `biome-ignore lint/plugin` comment says why; update the Template's own swallowed catches.
