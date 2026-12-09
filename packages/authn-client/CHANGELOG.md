# @n8io/baseline-authn-client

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
