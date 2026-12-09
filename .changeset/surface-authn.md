---
"@n8io/baseline-authn": major
"@n8io/baseline-authn-server": patch
"@n8io/baseline-authn-client": patch
---

The root now holds only what a Project calls: `Actor`, `Authn`, `AuthnClaims`, `AuthnOptions`, `AuthnMemoryUser`, `AuthnMemoryClient`, `authnCreate`, `authnMemoryTokenFetch` and `authnMemoryAuthorizationCreate` with their types. What authn-server and authn-client build on moves to `@n8io/baseline-authn/adapter`: `authnState`, `AuthnState`, the issuer, sign-in, token and verify types, the cookie helpers (`authnCookieKey`, `authnCookieSeal`, `authnCookieOpen`, `authnCookieNames`, `authnCookieSettings`), `AuthnRequiredError`, `AuthnInvalidError`, `authnRequestUrl*`, `authnReturnToSafe` and `authnTokenExpiresAt`. No aliases.
