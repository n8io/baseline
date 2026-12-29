---
"@n8io/baseline-feature-flags": patch
---

A server flag with a wrong type, a value outside `values` or a failing schema is reported once, not on every read. It is reported again after it reads well or fails for another of those three reasons.
