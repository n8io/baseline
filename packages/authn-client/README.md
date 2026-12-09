# @n8io/baseline-authn-client

**The signed-in Actor in a React Router UI**: loaders and actions read it or send the browser to sign-in, and the browser refreshes the token before it lapses.

```sh
pnpm add @n8io/baseline-authn-client
```

![A loader reads the Actor from the load context or redirects to /auth/sign-in with a returnTo, and the browser refresh middleware renews a token with under a minute left once per tab, using Web Locks, before a navigation](https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/authn-client.svg)

## Guarantees

| You get                                 | How                                                                                                                              |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **The Server's Actor in every loader**  | The load context carries what `@n8io/baseline-authn-server`'s cookie middleware set; `authnClientPageActorRequire` reads it.     |
| **Sign-in comes back to the page**      | With no Actor, a loader or action redirects to `/auth/sign-in?returnTo=<this page>`, without React Router's `.data` suffix.      |
| **Sign-ins that don't lapse mid-click** | Before a navigation or form submission with under a minute left, the browser refreshes once per tab, with Web Locks across tabs. |
| **A failed refresh never blocks**       | A refresh that fails or cannot reach the Server is left to the Server, which redirects to sign-in.                               |
| **A small browser bundle**              | `/browser` imports nothing but React Router's types: no schema library, no `@n8io/baseline-authn`.                               |

## Example

### Server (`@n8io/baseline-authn-server`)

The Server's cookie middleware sets `c.var.actor` and `c.var.authnExpiresAt`; see [`@n8io/baseline-authn-server`](../authn-server/README.md) for mounting it and the `/auth` routes. Your load context hands them to React Router:

```ts
// src/ui/context.ts: fill the contexts from the Hono request.
import {
	actorContext,
	authnExpiresAtContext,
} from "@n8io/baseline-authn-client";

new RouterContextProvider(
	new Map([
		[actorContext, c.var.actor],
		[authnExpiresAtContext, c.var.authnExpiresAt],
	]),
);
```

### Client (`@n8io/baseline-authn-client`)

```tsx
// src/ui/root.tsx: refresh in the browser; the root loader returns authnExpiresAt for it.
import { authnClientRefreshMiddleware } from "@n8io/baseline-authn-client/browser";

export const clientMiddleware = [authnClientRefreshMiddleware];
export const loader = ({ context }: Route.LoaderArgs) => ({
	authnExpiresAt: context.get(authnExpiresAtContext),
});
```

```ts
// A route's loader: the Actor, or a redirect to sign-in.
import { authnClientPageActorRequire } from "@n8io/baseline-authn-client";

export const loader = (args: Route.LoaderArgs) => {
	const actor = authnClientPageActorRequire(args);
	return fooList(actor);
};
```

## Reference

<details><summary><b>Exports</b></summary>

| Export                                                                                                                  | Does                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `actorContext`, `authnExpiresAtContext`                                                                                 | The React Router contexts your load context fills (`[actorContext, c.var.actor]`, `[authnExpiresAtContext, c.var.authnExpiresAt]`; without them `authnClientPageActorRequire` always redirects).                                               |
| `authnClientPageActorRequire(args)`                                                                                     | The signed-in Actor of a loader or action, else a document redirect to `/auth/sign-in?returnTo=<this page>`.                                                                                                                                   |
| `/browser`: `authnClientRefreshMiddleware`, `authnClientRefreshMiddlewareCreate(options?)`, `AuthnClientRefreshOptions` | The root route's `clientMiddleware`. Before a navigation or form submission with under a minute left on the token, it refreshes with `fetch`; the root loader returns `authnExpiresAt` for it to read. A failed refresh is left to the Server. |

The main entry runs on the Server, in loaders and actions; `/browser` runs in the browser. An API-only Project installs neither.

</details>

**Needs** `react-router` as a peer, and the routes of `@n8io/baseline-authn-server` mounted at `/auth`.
