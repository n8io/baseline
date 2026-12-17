---
"app": minor
---

A `re-export` lint rule fails an `export ... from` in any file that is not an `index.ts`: import a name from the file that defines it. A Project that splits a big script behind a re-exporting file moves its imports to the split files (or lists that file in `biome.json` under the `re-export.grit` override until it does).
