---
"@n8io/baseline-http": major
---

`httpRouterCreate` answers a QUERY route as a GET only when its route config sets `"x-query-get": true`; before, every flat QUERY also answered GET unless it set `"x-query-only": true`. The opt-out `x-query-only` is gone. Input in a URL lands in proxy logs and history, so a route that forgets the flag now stays QUERY only.
