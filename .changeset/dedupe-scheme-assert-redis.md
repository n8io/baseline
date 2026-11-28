---
"@n8io/baseline-redis": patch
---

`redisClientCreate` checks the `url` scheme with `sharedConnectionSchemeAssert` from `@n8io/baseline-shared`. The `TypeError` text is unchanged; a scheme written in upper case, or `redis:` without `//`, is now refused as a Postgres URL already was.
