---
"@n8io/baseline-shared": patch
---

Adds `sharedUrlPathCreate({ path, query })`, which returns a path with a query as one relative URL, built with the URL API and never by joining strings; it throws a `TypeError` for a `path` that names another host.
