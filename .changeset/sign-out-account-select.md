---
"@n8io/baseline-authn": minor
"@n8io/baseline-authn-server": minor
---

A sign-out at a provider without an `end_session_endpoint`, such as Google, no longer looks broken (#1261): the next sign-in asks which account to use (`prompt=select_account`) instead of signing the same person in unasked. `authnCreate` warns about such a provider at startup when it has a `logger`.
