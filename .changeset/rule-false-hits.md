---
"app": patch
---

Three checks stop reporting what is not wrong (#1214): A36 no longer reads "sentry" inside a longer word (`PresentryItem`), A29 reports one change once instead of once per Model, and the piece-marker check skips gitignored files such as `.agents/scratchpad/`.
