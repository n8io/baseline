---
"app": patch
---

The Template's property tests use fast-check 5, which has no default export, so they import it as `import * as fc from "fast-check"` and await `fc.assert`, which now returns a Promise.
