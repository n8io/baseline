---
"app": patch
---

CI keeps the type check's saved results when `pnpm check` fails or runs out of time, so the next run starts from them. `pnpm piece-check` names its time limit when that is what stopped it, instead of a crash (#1291).
