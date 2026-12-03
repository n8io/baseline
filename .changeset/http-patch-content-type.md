---
"@n8io/baseline-http": minor
---

`httpRouterCreate` now also requires a PATCH to name its body's media type: a PATCH without a `Content-Type` answers 400 `ValidationFailed`, like a QUERY, and one with a type its route does not take answers 415. A merge patch (RFC 7396) may leave every field out, so without this a PATCH with no body would skip validation and change nothing.
