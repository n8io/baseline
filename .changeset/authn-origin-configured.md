---
"@n8io/baseline-authn": major
---

`authnCreate` takes a required `origin`, the Server's public origin (`https://app.example`, no path; a `TypeError` otherwise). Sign-in redirect and post-logout URIs are built on it, and `authnRequestUrlPublic(origin, path)` takes it in place of the request: a client's Host or `X-Forwarded-Proto` can no longer change them.
