---
"app": major
---

Two Biome plugins fail `pnpm check` in `scripts/`: `math-random` bans `Math.random` (use `node:crypto`; a retry jitter or a sample keeps it with a `biome-ignore lint/plugin` that says why), and `sleep-in-loop` bans an awaited `setTimeout`, `delay` or `sleep` in a loop (poll with `retryUntil` from `scripts/retry-until.ts`). A Project's own script that does either must change.
