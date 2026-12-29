# A QUERY that sets x-query-get with nested input fails at boot, not as a 404

Status: accepted, 2026-12-29. Amends [0013](0013-reads-with-input-are-query.md): a route that stays QUERY over nested input is no longer silent.

0013 let a route with nested input stay QUERY whatever `"x-query-get": true` said, so its GET answered 404 without any error at boot. The options were to keep that silent fallback, to refuse the flag over such input at boot, or to carry nested input in the query string. The choice is to throw a `TypeError` naming the route and the field when `openapi` registers it, because a query string cannot carry nested input and a silent 404 hides that. Everything else in 0013 stands.
