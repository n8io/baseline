---
"@n8io/baseline-redis": patch
---

`redisClientCreate` checks the `url` scheme with `sharedConnectionSchemeAssert` from `@n8io/baseline-shared`. The `TypeError` text is unchanged, and a scheme in any case and whitespace around the URL are still accepted. A `url` such as `redis:x` or `redis:/h`, which `new URL` parsed, is now refused as one that does not start with `redis://` or `rediss://`, as a Postgres URL already was.
