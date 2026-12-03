---
"app": minor
---

Every route has a body limit: 1 MB on `/api`, 5 MB elsewhere (a page's form post), both answering 413 `PayloadTooLarge`. The security headers add `upgrade-insecure-requests` and a deny-all Permissions-Policy, and `GET /auth/refresh` ignores a cross-site request.
