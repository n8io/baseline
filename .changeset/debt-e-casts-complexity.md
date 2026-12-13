---
"@n8io/baseline-cli": patch
"@n8io/baseline-sdk": patch
"@n8io/baseline-shared": patch
"@n8io/baseline-shutdown": patch
---

Internal refactor with no behavior change: the login, fetch, breaker and shutdown code is split into small functions, and type casts are replaced with type guards.
