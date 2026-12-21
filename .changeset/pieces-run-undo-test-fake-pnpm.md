---
"app": patch
---

The `pieceRemove` undo test in `pieces-run.test.ts` runs its check through a fake `pnpm` instead of spawning real ones, so `pnpm piece-check` no longer fails it on a busy machine. A Project gets this with `pnpm template-upgrade`.
