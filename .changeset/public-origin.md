---
"@n8io/baseline-http": minor
"app": patch
---

Page form posts work behind a proxy that ends TLS (#1243). React Router compares a post's `Origin` with the request's URL, which named the proxy's plain http hop, and answered 400. `httpPublicOriginCreate({ origin })` gives the pages each request on `APP_URL`'s origin, never one the client chooses.
