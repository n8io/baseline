---
"@n8io/baseline-http": minor
---

`httpRouterCreate` answers every QUERY route (RFC 10008: a safe, idempotent read whose input is a JSON body) as a GET too, with the body's fields in the query string (`?limit=2&archived=true&tag=a&tag=b`). The GET goes through the route's own body schema and handler: each value is read as its field's number or boolean, a list field takes its key once or repeated, and anything else fails with the same 400 the QUERY gives. Only the QUERY is in the OpenAPI document. A route stays QUERY only when its input is nested, or when it sets `"x-query-only": true` in `createRoute` because its input may hold personal data. A QUERY without a `Content-Type` now answers 400, and with one that is not JSON, 415.
