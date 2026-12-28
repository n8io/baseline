---
"@n8io/baseline-http": patch
---

`httpForwardedParse` returns no elements for a header with an unterminated quote, so a client cannot hide a proxy's element and pick its own rate-limit address.
