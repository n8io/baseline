---
"app": minor
---

A context may hold a `testing/` folder for the helpers its tests share (#1214). Rules A1, A19, A27 and A30 do not apply there, and A24 fails production code that imports it.
