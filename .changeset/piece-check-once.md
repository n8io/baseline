---
"app": patch
---

`pnpm piece-check` runs `pnpm check` once for a piece that goes after others (`redis`, `queue`, `sdk`), not once per removal, so a large Project's check of it stays inside the limit (#1302). Each removal formats only the files it changed.
