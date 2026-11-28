---
"@n8io/baseline-redis": patch
---

`redisClientCreate` checks the `url` scheme with `sharedConnectionSchemeAssert` from `@n8io/baseline-shared`. The `TypeError` text is unchanged; `redis:` without `//` is now refused, as a Postgres URL without it already was; the scheme is read in any case.
