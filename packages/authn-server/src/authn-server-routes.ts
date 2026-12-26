import type { Authn } from "@n8io/baseline-authn";
import { authnReturnToSafe, authnState } from "@n8io/baseline-authn/adapter";
import { type Context, Hono } from "hono";
import {
	type AuthnServerRefusedRespond,
	authnServerRefusedRespondDefault,
} from "./authn-server-refused-respond.ts";
import {
	authnServerRoutesMemorySignIn,
	authnServerRoutesMemoryToken,
} from "./authn-server-routes-memory.ts";
import { authnServerRoutesRefresh } from "./authn-server-routes-refresh.ts";
import {
	authnServerRoutesSignInCallback,
	authnServerRoutesSignInStart,
} from "./authn-server-routes-sign-in.ts";
import { authnServerRoutesSignOut } from "./authn-server-routes-sign-out.ts";
import { authnServerSignInPageMemoryForm } from "./authn-server-sign-in-page.ts";

const returnToQuery = (c: Context): string =>
	authnReturnToSafe(c.req.query("returnTo"));

/** What `authnServerRoutesCreate` takes as its second argument. */
export type AuthnServerRoutesOptions = {
	/** The app's own answer to a person its `actorLookup` turned away at sign-in; `null` shows the sign-in failed page (403). */
	refusedRespond?: AuthnServerRefusedRespond | null;
};

/**
 * `/sign-in`, `/refresh` and `/sign-out`, plus `/callback` with an OIDC provider or `POST /token`
 * with the memory issuer.
 * Mount them at `/auth`, and nowhere else: `app.route("/auth", authnServerRoutesCreate(authn))`. The
 * middleware, cookie paths and page helpers all name `/auth`.
 */
export const authnServerRoutesCreate = (
	authn: Authn,
	options: AuthnServerRoutesOptions = {},
): Hono => {
	const routes = new Hono();
	const state = authnState(authn, "authnServerRoutesCreate");
	const { issuer } = state;
	const refusedRespond =
		options.refusedRespond ?? authnServerRefusedRespondDefault;
	routes.use("*", async (c, next) => {
		await next();
		c.header("Cache-Control", "no-store");
	});
	routes.get("/sign-in", (c) =>
		issuer.kind === "memory"
			? c.html(
					authnServerSignInPageMemoryForm({
						returnTo: returnToQuery(c),
						users: issuer.users,
					}),
				)
			: authnServerRoutesSignInStart({
					c,
					authn: state,
					issuer,
					returnTo: returnToQuery(c),
				}),
	);
	routes.get("/refresh", (c) => authnServerRoutesRefresh(c, state));
	routes.post("/sign-out", (c) => authnServerRoutesSignOut(c, state));
	if (issuer.kind === "memory") {
		routes.post("/sign-in", (c) =>
			authnServerRoutesMemorySignIn({
				c,
				authn: state,
				issuer,
				refusedRespond,
			}),
		);
		routes.post("/token", (c) => authnServerRoutesMemoryToken({ c, issuer }));
	} else {
		routes.get("/callback", (c) =>
			authnServerRoutesSignInCallback({
				c,
				authn: state,
				issuer,
				refusedRespond,
			}),
		);
	}
	return routes;
};
