---
"@n8io/baseline-cli": patch
---

`login` no longer follows a redirect from the token endpoint. A 3xx now fails the login with an error naming the redirect, so the client secret is never re-sent to another URL.
