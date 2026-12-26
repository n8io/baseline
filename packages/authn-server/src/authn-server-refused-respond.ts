import type { Context } from "hono";
import { authnServerSignInPageFailed } from "./authn-server-sign-in-page.ts";

/** Answers the browser of a person the app's `actorLookup` turned away at sign-in. Build the Response with `c`, whose headers clear the cookies. */
export type AuthnServerRefusedRespond = (
	c: Context,
	refusal: {
		/** What `actorLookup` returned as `refused`. */
		reason: string;
		/** The page the person asked for, a path on this site. */
		returnTo: string;
	},
) => Response | Promise<Response>;

/** The answer when the app supplies none: the sign-in failed page. */
export const authnServerRefusedRespondDefault: AuthnServerRefusedRespond = (
	c,
	{ returnTo },
) => c.html(authnServerSignInPageFailed(returnTo), 403);
