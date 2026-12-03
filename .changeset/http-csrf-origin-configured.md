---
"@n8io/baseline-http": major
---

`httpCsrf` is now `httpCsrfCreate({ origin })`: it checks `Origin` against the configured public origin (`https://app.example`, no path; a `TypeError` otherwise) and no longer reads the request's Host or `X-Forwarded-Proto`, which a client could set.
