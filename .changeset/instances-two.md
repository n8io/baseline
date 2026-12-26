---
"app": patch
---

`test/e2e/instances.test.ts` boots two Servers at once, not three. Two show that instances share nothing, and take about a third less time on a 2-CPU runner (#1306).
