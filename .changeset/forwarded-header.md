---
"@n8io/baseline-http": minor
"app": minor
---

`httpForwardedParse` and `httpForwardedNodeAddress` read an RFC 7239 `Forwarded` header. `TRUSTED_PROXY_HEADER` (`x-forwarded-for` by default, or `forwarded`) names the header the rate limit reads the client IP from when `TRUSTED_PROXY_COUNT` is above 0; an entry that is not an IP falls back to the socket address.
