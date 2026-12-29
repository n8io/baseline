---
"@n8io/baseline-authn-server": patch
---

A link from another site, such as webmail or chat, now refreshes a lapsed sign-in instead of sending the person through sign-in again. Every other cross-site and same-site request to `/auth/refresh` is still refused.
