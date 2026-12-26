---
"app": patch
---

`pnpm context-create --reads` works for a Model made with fields: the ACL it writes keeps the Model's first text field, or its first field, instead of a `name` that is not there (#1213).
