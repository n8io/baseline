---
"app": patch
---

A generated Model's tests take their example data from one file, `testing/<model>-input.ts` (#1213): when a Model's fields change, change its input there instead of in every test.
