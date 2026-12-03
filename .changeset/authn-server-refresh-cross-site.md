---
"@n8io/baseline-authn-server": minor
---

`GET /auth/refresh` no longer rotates the cookies for a request another site caused (`Sec-Fetch-Site: cross-site` or `same-site`): it answers 401, or redirects to sign-in when given a `returnTo`. `same-origin`, `none` and no header go ahead.
