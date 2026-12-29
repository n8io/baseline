# @n8io/baseline-authn-server

**Sign-in and the Actor for a Hono Server**: mount the `/auth` routes, and every API and page request carries the Actor of its bearer token or sign-in cookie.

```sh
pnpm add @n8io/baseline-authn-server @n8io/baseline-authn
```

![A request meets the middleware: a valid cookie or bearer token becomes the Actor on c.var.actor, no token stays anonymous, an invalid token is a 401 on the API or cleared cookies and sign-in on a page, and a page GET expiring within 10 seconds goes through /auth/refresh](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/authn-server.svg)

## Guarantees

| You get                                 | How                                                                                                                                                                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One Actor, pages and API alike**      | Both middlewares set `c.var.actor` and `c.var.authnExpiresAt` from the `Authn` that `@n8io/baseline-authn` makes.                                                                                                            |
| **A bad token is never anonymous**      | No token: anonymous. An invalid one: 401 `AuthnInvalid` on the API, cleared cookies and sign-in again on a page.                                                                                                             |
| **Sign-ins that don't lapse mid-click** | A page GET whose token expires within 10 s goes through `/auth/refresh` first; a refresh another tab just made needs no new grant.                                                                                           |
| **An outage is not a sign-out**         | A provider or key set that fails answers 500, and a failed refresh leaves the cookies alone, unless the token is too large for a browser unless the token is too large for a browser; only the provider saying no signs out. |
| **Traces name the Actor**               | The middleware sets `user.id` to the Actor's id on the request's span.                                                                                                                                                       |
| **No provider code here**               | The routes speak HTTP only; the code flow, tokens and cookie encryption are `@n8io/baseline-authn`'s, so no export names a vendor.                                                                                           |

## Example

### Server (`@n8io/baseline-authn-server`)

```ts
import { authnCreate } from "@n8io/baseline-authn";
import {
	authnServerActorRequire,
	authnServerMiddlewareCreate,
	authnServerRoutesCreate,
} from "@n8io/baseline-authn-server";
import { except } from "hono/combine";

const authn = await authnCreate(options); // see @n8io/baseline-authn
const pages = authnServerMiddlewareCreate(authn, { source: "cookie" });
app.use("*", except(["/api/*"], pages));
app.use("/api/v1/*", authnServerMiddlewareCreate(authn, { source: "bearer" }));
app.route("/auth", authnServerRoutesCreate(authn));
app.get("/api/v1/me", (c) => c.json(authnServerActorRequire(c)));
```

### Client (`@n8io/baseline-authn-client`)

A React Router UI reads the Actor this middleware sets: fill its load context from `c.var.actor` and `c.var.authnExpiresAt`, then call `authnClientPageActorRequire` in a loader. See [`@n8io/baseline-authn-client`](../authn-client/README.md) for the full setup.

```ts
import { authnClientPageActorRequire } from "@n8io/baseline-authn-client";
import type { Route } from "./+types/foo";

export const loader = (args: Route.LoaderArgs) =>
	authnClientPageActorRequire(args); // the Actor, or a redirect to /auth/sign-in
```

A route test builds its own app with `authnTestBearerCreate` from `@n8io/baseline-authn/testing`, as that Package's README shows.

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                         | Does                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `authnServerMiddlewareCreate(authn, { source })`, `AuthnServerMiddlewareOptions`                               | Sets `c.var.actor` and `c.var.authnExpiresAt` from a `"bearer"` token (API) or the `"cookie"` sign-in (pages). A missing token stays anonymous; an invalid one is a 401 or a redirect to sign-in. Throws a `TypeError` on a `source` that is neither `"bearer"` nor `"cookie"`. |
| `authnServerRoutesCreate(authn, { refusedRespond }?)`, `AuthnServerRoutesOptions`, `AuthnServerRefusedRespond` | `/sign-in`, `/refresh` and `/sign-out`, plus `/callback` with an OIDC provider or `POST /token` with the memory issuer. Mount them at `/auth` and nowhere else: the middleware, cookie paths and page helpers name `/auth`. See Routes and cookies, and Turning a person away.  |
| `authnServerActorRequire(c)`                                                                                   | The signed-in Actor of an API request, else it throws `AuthnRequiredError` (401). `httpErrorHandle` from `@n8io/baseline-http` turns it into a problem body.                                                                                                                    |

Each function throws a `TypeError` for an `authn` that `authnCreate` did not return.

</details>

<details><summary><b>Turning a person away</b></summary>

When the app's `actorLookup` (`@n8io/baseline-authn`) returns `{ refused: reason }`, the sign-in ends without cookies. `refusedRespond` answers the browser, with the reason and the page the person asked for:

```ts
const routes = authnServerRoutesCreate(authn, {
	refusedRespond: (c, { reason }) => c.html(noAccessPage(reason), 403), // your page: say what to do next
});
app.route("/auth", routes);
```

- Build the Response with `c`, whose headers clear the cookies. It may redirect to a page of the app, as long as that page needs no Actor.
- Without it, the person sees the "sign-in failed" page (403).
- A person turned away while signed in loses the cookies and goes to sign-in, which ends the same way.
- The API answers 403 `AuthnRefused`, not 401, because signing in again would not help.

</details>

<details><summary><b>Routes and cookies</b></summary>

Every route answers `Cache-Control: no-store`. Register `<public origin>/auth/callback` as the redirect URI and `<public origin>/` as the post-logout redirect at your provider; the public origin is the `origin` you gave `authnCreate`, never the request's Host or `x-forwarded-proto`.

- `GET /auth/sign-in?returnTo=…`: starts the code flow (PKCE, `state`, `nonce`), or shows the memory issuer's sign-in page. `returnTo` keeps only a same-site path, else `/`.
- `GET /auth/callback`: finishes the code flow, sets the cookies and redirects to `returnTo`. A refused flow shows a "sign-in failed" page (400), as does a token too large for a cookie.
- `GET /auth/refresh?returnTo=…`: refreshes both cookies and redirects back, or to sign-in when it fails. Without `returnTo` (the client middleware) it answers `{ expiresAt }` or 401. A token another tab just refreshed needs no new grant, and a failed refresh leaves the cookies alone, unless the token is too large for a browser.
- `POST /auth/sign-in`: the memory issuer's sign-in form (`who`, optional `returnTo`); an unknown `who` is 400.
- `POST /auth/sign-out`: clears the cookies, revokes the refresh token where the provider supports it, and ends the provider's session where it has an end-session endpoint. Where it has none (Google, for one), that session stays open, so the next sign-in sends `prompt=select_account` and the provider asks which account to use. A provider that refuses that prompt (Clerk) is asked for a login instead (`prompt=login`), and for neither when it refuses both. Whoever picks the same account may still get in without a password: on a shared computer, sign out of the provider too. A `prompt` in `authorizeParams` replaces it.
- `POST /auth/token`: the memory issuer's client-credentials grant. See Machine clients.

A browser keeps about 4,096 bytes per cookie (name and value, sealed), so a token that makes a larger one, such as one with many claims or groups, signs no one in: the cookies are cleared, one warn is logged, sign-in shows the "sign-in failed" page (400), and `/auth/refresh` answers as a failed refresh (401, or sign-in). Ask your provider for smaller tokens.

The cookies are `__Host-authn` (access, path `/`, 30 days), `__Secure-authn-refresh` (path `/auth`, 30 days), `__Secure-authn-signed-out` (path `/auth`, 30 days, only after a sign-out the provider did not take part in) and `__Secure-authn-flow` (path `/auth/callback`, 10 minutes). A page GET whose token expires within 10 s goes through `/auth/refresh` first. A form post with an expired token cannot be replayed, so it signs in again. React Router's data requests get a document redirect, since they cannot follow one across sites.

</details>

**Needs** `hono` and `@opentelemetry/api` as peers, and `@n8io/baseline-authn` for the `Authn`. Zod is its own dependency, not yours.
