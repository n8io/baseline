---
"app": minor
---

A NUL in a Model's text now answers 400, not a 500 from Postgres, and a list's `cursor` is capped at 2048 characters (a longer one answers 400 through the schema and reads as the first page in `cursorDecode`). To upgrade a Project: copy `src/text-schema.ts` and `src/cursor-schema.ts` from the Template, build each Model's text fields from `textSchema` (`textSchema.trim().min(1).max(100)`) and each list's `cursor` from `cursorSchema`, and add `../../../cursor-schema.ts` and `../../../text-schema.ts` to the A2 import exception for `domain/` in `biome.json`. The Template's foo and bar tables also gain the indexes their sorted lists read (`name COLLATE "C"`, `created_at` and `updated_at`, each ending in `id`; bar's led by `foo_id`), in the `sort_indexes` migration: index each sort you allow the same way, with the id last and a text column as `COLLATE "C"`.
