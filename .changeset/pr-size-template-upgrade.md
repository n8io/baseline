---
"app": patch
---

The `pr-size` job no longer fails a Template upgrade: a pull request that moves `.template.json`'s `release` to a newer one has no size limit, because the diff is the Template's own and cannot be split. Every other pull request keeps the 1,500-line limit.
