---
"@n8io/baseline-http": major
"app": major
---

A QUERY route that sets `"x-query-get": true` now makes the router's `openapi()` throw a `TypeError` at boot, naming the route, when its body is not an object schema or has a body field a query string cannot carry (nested, a mixed union, `z.date()`, `z.coerce.date()`, or a few other types a query string cannot carry). Before, the route answered its GET with a 404. Nullable lists are read as lists now. A Project with a route that throws must change the body schema or drop the `x-query-get` flag.
