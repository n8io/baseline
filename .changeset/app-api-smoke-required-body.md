---
"app": patch
---

`pnpm api-smoke` skips a QUERY route whose JSON body requires a field (a list that needs a `tournamentId`), because an empty body answers 400. It called every QUERY route before, which assumed each field was optional.
