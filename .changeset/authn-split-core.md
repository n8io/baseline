---
"@n8io/baseline-authn": major
---

authn is split by job (#654): this Package keeps the core (OIDC, JWT, cookie encryption, the memory issuer and its clients), the Hono routes and middleware move to the new `@n8io/baseline-authn-server`, and the React Router helpers to the new `@n8io/baseline-authn-client`. It has no peer dependencies any more: no `hono`, `react-router` or `@opentelemetry/api`.

Migration: `pnpm add @n8io/baseline-authn-server` (and `@n8io/baseline-authn-client` for a UI), then change the imports.

| Before (`@n8io/baseline-authn`)                                                                              | After                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `authnMiddlewareCreate`, `AuthnMiddlewareOptions`                                                            | `authnServerMiddlewareCreate`, `AuthnServerMiddlewareOptions` from `@n8io/baseline-authn-server`                                             |
| `authnRoutesCreate`                                                                                          | `authnServerRoutesCreate` from `@n8io/baseline-authn-server`                                                                                 |
| `authnActorRequire`                                                                                          | `authnServerActorRequire` from `@n8io/baseline-authn-server`                                                                                 |
| `/react-router`: `actorContext`, `authnExpiresAtContext`                                                     | the same names from `@n8io/baseline-authn-client`                                                                                            |
| `/react-router`: `authnPageActorRequire`                                                                     | `authnClientPageActorRequire` from `@n8io/baseline-authn-client`                                                                             |
| `/client`: `authnRefreshClientMiddleware`, `authnRefreshClientMiddlewareCreate`, `AuthnRefreshClientOptions` | `authnClientRefreshMiddleware`, `authnClientRefreshMiddlewareCreate`, `AuthnClientRefreshOptions` from `@n8io/baseline-authn-client/browser` |

The `/react-router` and `/client` subpaths are gone. Unchanged: `authnCreate` and its options, `Actor`, the errors, `authnMemoryTokenFetch`, `authnMemoryAuthorizationCreate`, and everything on `/testing`. `c.var.actor` and `c.var.authnExpiresAt` are typed once `@n8io/baseline-authn-server` is imported.

New, for authn adapters such as the two above (a Project calls none of it): `authnState` and the issuer, token and verify types, `authnCookieNames`, `authnCookieSettings`, `authnCookieKey`, `authnCookieSeal`, `authnCookieOpen`, `authnTokenExpiresAt`, `authnReturnToSafe` and the `authnRequestUrl*` helpers. None names a vendor type: `AuthnOidcIssuer` offers `signInStart`, `signInFinish`, `tokensRefresh`, `refreshTokenRevoke` and `signOutUrl` in place of the openid-client configuration. `authnTestTokenCreate` takes an optional `expiresInSeconds` for a token that has already lapsed.
