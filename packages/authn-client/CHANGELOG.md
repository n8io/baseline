# @n8io/baseline-authn-client

## 1.0.4

### Patch Changes

- 05ac1d5: Internal cleanup with no behavior change: fewer type casts, and token verification, the cookie middleware and the test OIDC provider split into smaller functions.
- Updated dependencies [05ac1d5]
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-authn@10.0.2
  - @n8io/baseline-shared@1.1.2

## 1.0.3

### Patch Changes

- d0cea59: The READMEs show how a request becomes an Actor and how the browser keeps it fresh, with a diagram each, and the examples are split into a Server half and a Client half that point at each other.
- 890a574: The root now holds only what a Project calls: `Actor`, `Authn`, `AuthnClaims`, `AuthnOptions`, `AuthnMemoryUser`, `AuthnMemoryClient`, `authnCreate`, `authnMemoryTokenFetch` and `authnMemoryAuthorizationCreate` with their types. What authn-server and authn-client build on moves to `@n8io/baseline-authn/adapter`: `authnState`, `AuthnState`, the issuer, sign-in, token and verify types, the cookie helpers (`authnCookieKey`, `authnCookieSeal`, `authnCookieOpen`, `authnCookieNames`, `authnCookieSettings`), `AuthnRequiredError`, `AuthnInvalidError`, `authnRequestUrl*`, `authnReturnToSafe` and `authnTokenExpiresAt`. No aliases.
- Updated dependencies [890a574]
  - @n8io/baseline-authn@10.0.0

## 1.0.2

### Patch Changes

- c0828bb: Build every URL with the native URL API instead of joining strings, so the sign-in redirects, the OpenPanel track URL, the memory token call and the CLI login messages come out as before. Two visible changes: a query built for a sign-in redirect encodes a space as `+` (it was `%20`; both decode the same), and `sdkFetch`'s refusal reads `refusing to send a token to http://host, which is not https` (was `...host: it is not https`). `@n8io/baseline-authn-server` and `@n8io/baseline-authn-client` now depend on `@n8io/baseline-shared`.
- Updated dependencies [c0828bb]
- Updated dependencies [c0828bb]
  - @n8io/baseline-authn@9.0.1
  - @n8io/baseline-shared@1.1.1

## 1.0.1

### Patch Changes

- Updated dependencies [be8078d]
- Updated dependencies [c91b401]
  - @n8io/baseline-authn@9.0.0

## 1.0.0

### Major Changes

- 045c1ef: New Package, split out of `@n8io/baseline-authn` (#654): `actorContext`, `authnExpiresAtContext` and `authnClientPageActorRequire` for loaders and actions, and on `/browser` the refresh middleware `authnClientRefreshMiddleware`. They behave as the old `/react-router` and `/client` subpaths did; see the `@n8io/baseline-authn` changeset for the migration.

### Patch Changes

- Updated dependencies [045c1ef]
  - @n8io/baseline-authn@8.0.0
