# @n8io/baseline-authn-server

## 2.0.1

### Patch Changes

- c0828bb: Build every URL with the native URL API instead of joining strings, so the sign-in redirects, the OpenPanel track URL, the memory token call and the CLI login messages come out as before. Two visible changes: a query built for a sign-in redirect encodes a space as `+` (it was `%20`; both decode the same), and `sdkFetch`'s refusal reads `refusing to send a token to http://host, which is not https` (was `...host: it is not https`). `@n8io/baseline-authn-server` and `@n8io/baseline-authn-client` now depend on `@n8io/baseline-shared`.
- Updated dependencies [c0828bb]
- Updated dependencies [c0828bb]
  - @n8io/baseline-authn@9.0.1
  - @n8io/baseline-shared@1.1.1

## 2.0.0

### Major Changes

- be8078d: The sign-in callback and sign-out routes build the redirect and post-logout URIs on the `origin` given to `authnCreate`, not on the request's Host or `X-Forwarded-Proto`.

### Minor Changes

- c91b401: `GET /auth/refresh` no longer rotates the cookies for a request another site caused (`Sec-Fetch-Site: cross-site` or `same-site`): it answers 401, or redirects to sign-in when given a `returnTo`. `same-origin`, `none` and no header go ahead.

### Patch Changes

- Updated dependencies [be8078d]
- Updated dependencies [c91b401]
- Updated dependencies [c91b401]
  - @n8io/baseline-authn@9.0.0
  - @n8io/baseline-logger@4.2.1

## 1.0.0

### Major Changes

- 045c1ef: New Package, split out of `@n8io/baseline-authn` (#654): the `/auth` routes (`authnServerRoutesCreate`), the bearer and cookie middleware (`authnServerMiddlewareCreate`) and `authnServerActorRequire` for a Hono Server. They behave as `authnRoutesCreate`, `authnMiddlewareCreate` and `authnActorRequire` did; see the `@n8io/baseline-authn` changeset for the migration.

### Patch Changes

- Updated dependencies [045c1ef]
- Updated dependencies [18c2f4c]
  - @n8io/baseline-authn@8.0.0
  - @n8io/baseline-logger@4.2.0
