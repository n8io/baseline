---
"@n8io/baseline-http": minor
"app": minor
---

`httpForwardedParse` and `httpForwardedNodeAddress` read an RFC 7239 `Forwarded` header. The rate limit's client IP now prefers `Forwarded` over `X-Forwarded-For` when the request has one with a `for` and `TRUSTED_PROXY_COUNT` is above 0.
