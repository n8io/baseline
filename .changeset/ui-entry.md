---
"app": patch
---

What the browser tests and `pnpm ui-shot --entry` know of the example page's form is in one file, `scripts/ui-entry.ts`, so a Project that replaces that page changes one file instead of every browser test (#1212).
