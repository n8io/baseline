# @n8io/baseline-authn-server

## 2.2.2

### Patch Changes

- 98937eb: A link from another site, such as webmail or chat, now refreshes a lapsed sign-in instead of sending the person through sign-in again. Every other cross-site and same-site request to `/auth/refresh` is still refused.
- c7a9029: Sign-in with a `returnTo` too long for its cookie now works and lands on `/`, instead of failing after the provider.
- dad3fa9: A token that makes a sign-in cookie larger than the 4,096 bytes a browser keeps now shows the sign-in failed page (401 or sign-in on refresh) and logs one warn, instead of redirecting back to sign-in forever.
- Updated dependencies [8aa967e]
- Updated dependencies [6ddc72b]
- Updated dependencies [c7a9029]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0
  - @n8io/baseline-logger@6.1.0

## 2.2.1

### Patch Changes

- 0b708fc: A sign-in after a sign-out works again on a provider that refuses `prompt=select_account`, such as Clerk: the callback asks for `prompt=login` instead, and for no prompt when that is refused too. An app that set `authorizeParams: { prompt: "" }` to get around it can drop that (#1310).
- Updated dependencies [0b708fc]
  - @n8io/baseline-authn@10.3.1

## 2.2.0

### Minor Changes

- 5cb8123: A sign-out at a provider without an `end_session_endpoint`, such as Google, no longer looks broken (#1261): the next sign-in asks which account to use (`prompt=select_account`) instead of signing the same person in unasked. `authnCreate` warns about such a provider at startup when it has a `logger`.

### Patch Changes

- Updated dependencies [5cb8123]
  - @n8io/baseline-authn@10.3.0

## 2.1.0

### Minor Changes

- aac175d: A person the app's `actorLookup` turns away gets the app's own answer: `authnServerRoutesCreate` takes `refusedRespond(c, { reason, returnTo })`, and shows the sign-in failed page (403) without it. The sign-in leaves no cookies. The API answers 403 `AuthnRefused` and the MCP 403 `access_denied`, because signing in again would not help (#1215).

### Patch Changes

- 887d2bd: `authnCreate` takes an optional `actorLookup`, one function that turns the provider's Actor into the app's own, such as a user id and roles from its own table. It gets the issuer, the claims and the mapped Actor; `{ refused: reason }` turns the person away, and a throw is an outage. `authnTestBearerCreate` takes it too. In the Template, `server.ts` holds the sign-in options once and the MCP reuses them, so a person is the same Actor on pages, the API and the MCP (#1215).
- Updated dependencies [887d2bd]
- Updated dependencies [aac175d]
  - @n8io/baseline-authn@10.2.0

## 2.0.6

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.
- Updated dependencies [e857cc2]
  - @n8io/baseline-authn@10.1.0

## 2.0.5

### Patch Changes

- 0f94c87: The sign-in pages escape `'` too, through the shared HTML escape.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0

## 2.0.4

### Patch Changes

- 05ac1d5: Internal cleanup with no behavior change: fewer type casts, and token verification, the cookie middleware and the test OIDC provider split into smaller functions.
- bb5adfa: Replace home-grown shapes with open standards. Every 401 now carries a `WWW-Authenticate` challenge (RFC 9110 15.5.2), `Bearer error="invalid_token"` for a bad bearer token (RFC 6750). Logs use OpenTelemetry names (`http.route`, `http.response.status_code`), enforced by the new `log-field-semconv` lint rule. Redis reconnects wait a full-jitter exponential delay. The feature-flags domain name is a UUID, and the SDK builds its request URL with the URL API.
- Updated dependencies [05ac1d5]
- Updated dependencies [93e7ad4]
- Updated dependencies [b43cf6e]
- Updated dependencies [67bc19e]
- Updated dependencies [ef61a96]
  - @n8io/baseline-authn@10.0.2
  - @n8io/baseline-logger@5.0.1
  - @n8io/baseline-shared@1.1.2

## 2.0.3

### Patch Changes

- aebe4a0: Updates dependencies to their latest minor and patch releases.
- Updated dependencies [aebe4a0]
  - @n8io/baseline-authn@10.0.1

## 2.0.2

### Patch Changes

- d0cea59: The READMEs show how a request becomes an Actor and how the browser keeps it fresh, with a diagram each, and the examples are split into a Server half and a Client half that point at each other.
- 890a574: The root now holds only what a Project calls: `Actor`, `Authn`, `AuthnClaims`, `AuthnOptions`, `AuthnMemoryUser`, `AuthnMemoryClient`, `authnCreate`, `authnMemoryTokenFetch` and `authnMemoryAuthorizationCreate` with their types. What authn-server and authn-client build on moves to `@n8io/baseline-authn/adapter`: `authnState`, `AuthnState`, the issuer, sign-in, token and verify types, the cookie helpers (`authnCookieKey`, `authnCookieSeal`, `authnCookieOpen`, `authnCookieNames`, `authnCookieSettings`), `AuthnRequiredError`, `AuthnInvalidError`, `authnRequestUrl*`, `authnReturnToSafe` and `authnTokenExpiresAt`. No aliases.
- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
- Updated dependencies [890a574]
  - @n8io/baseline-logger@5.0.0
  - @n8io/baseline-authn@10.0.0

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
