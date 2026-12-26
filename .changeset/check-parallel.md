---
"app": patch
---

`pnpm check` runs Biome and tsc at the same time, and CI keeps tsc's build info between runs, so a large Project stays inside the 30 s budget. CI now says so when the budget is what stopped it (#1291).
