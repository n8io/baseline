---
"@n8io/baseline-authn": minor
---

OIDC access tokens are now verified against an algorithm allow-list (`RS256`, `PS256`, `ES256`, `EdDSA`, overridable with `accessTokenAlgorithms`), with 5 seconds of clock tolerance, and an optional `accessTokenType` (such as `"at+jwt"`) checks the `typ` header so an ID token cannot pass as an access token.
