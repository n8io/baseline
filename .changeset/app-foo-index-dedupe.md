---
"app": patch
---

The Template's foo and bar tables drop the single-column `created_at` and `updated_at` indexes (and bar's `foo_id, created_at`) that the sort indexes ending in `id` already cover, in the `foo_sort_indexes_dedupe` migration. To upgrade a Project: drop any index whose columns lead another index of the same table, as the sort indexes do.
