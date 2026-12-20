---
"app": patch
---

`glossary-check` no longer reads a regex literal as prose: a pattern such as `/\b(test|exam)\b/i`, which matches words in outside data, cannot trip an `_Avoid_` alias. Strings and comments are still checked. A Project gets this with `pnpm template-upgrade`.
