---
"app": minor
---

Rule A14 asks for a `<other>.deleted` handler only when that Event's own context publishes it, and no longer misses another context's id in a column with a suffix, such as `member_id_lo` (#1214).
