---
"@n8io/baseline-http": major
"app": major
---

`httpRouterCreate` now throws a `TypeError` at boot, naming the route, when a QUERY route sets `"x-query-get": true` and either its body is not an object schema or a body field a query string cannot carry (nested, a mixed union, a date) is unreadable. Before, the route answered its GET with a 404 or quietly skipped the field. Nullable and optional lists now read as lists. A Project with such a route must change the body schema or drop the `x-query-get` flag.
