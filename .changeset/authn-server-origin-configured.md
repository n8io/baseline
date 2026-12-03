---
"@n8io/baseline-authn-server": major
---

The sign-in callback and sign-out routes build the redirect and post-logout URIs on the `origin` given to `authnCreate`, not on the request's Host or `X-Forwarded-Proto`.
