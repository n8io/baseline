---
"@n8io/baseline-shared": patch
---

Adds the helpers `sharedWarnThrottle` (a warning at most once per interval, with the count it swallowed), `sharedLazy` (a value made on first use) and `sharedConnectionSchemeAssert` (a connection string's scheme check for any list of schemes). `sharedConnectionUrlAssert` now calls the last one, throws the same `TypeError` as before, and now accepts `POSTGRES://` in any case, as URI schemes are case-insensitive.
