---
"@n8io/baseline-http": patch
"app": patch
---

`httpRouterCreate` now throws a `TypeError` naming the route and the field when a QUERY route sets `"x-query-get": true` over a body field a query string cannot carry (nested, a mixed union, a date); before, the route answered its GET with a 404.
