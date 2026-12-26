---
"app": minor
---

`pnpm model-create` takes the Model's fields, as in `pnpm model-create school attendance day:date status:text score:number present:boolean` (#1213). They take the place of the unique `name` in the schema, table, API, pages, seed and tests. Without fields the command writes what it did before.
