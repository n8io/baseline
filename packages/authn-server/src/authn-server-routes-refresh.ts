import {
	type AuthnState,
	authnReturnToSafe,
} from "@n8io/baseline-authn/adapter";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import type { Context } from "hono";
import { authnServerCookieGet } from "./authn-server-cookie.ts";
import { authnServerRoutesAccessFreshFor } from "./authn-server-routes-access-fresh-for.ts";
import { authnServerRoutesTokensStore } from "./authn-server-routes-tokens.ts";

const refreshSkipMs = 60_000;

const refreshRun = async (
	c: Context,
	authn: AuthnState,
): Promise<number | undefined> => {
	const fresh = await authnServerRoutesAccessFreshFor({
		c,
		authn,
		minimumMs: refreshSkipMs,
	});
	if (fresh !== undefined) return fresh;
	const refreshToken = await authnServerCookieGet({
		c,
		key: authn.cookieKey,
		name: "refresh",
	});
	if (refreshToken === undefined || refreshToken === "invalid")
		return undefined;
	const tokens = await authn.issuer.tokensRefresh(refreshToken);
	if (tokens === undefined) return undefined;
	const stored = await authnServerRoutesTokensStore({ c, authn, tokens });
	return stored.status === "valid" ? stored.expiresAt : undefined;
};

/** A link or redirect from elsewhere that loads the whole tab, not a frame, fetch or image. */
const requestTopLevelNavigation = (c: Context): boolean =>
	c.req.method === "GET" &&
	c.req.header("Sec-Fetch-Mode") === "navigate" &&
	c.req.header("Sec-Fetch-Dest") === "document";

/** A browser says so when another site, or another subdomain, caused the request. */
const requestRefused = (c: Context): boolean => {
	const site = c.req.header("Sec-Fetch-Site");
	if (site === "cross-site") return !requestTopLevelNavigation(c);
	return site === "same-site";
};

/**
 * `GET /auth/refresh?returnTo=…` (a page whose token is expiring) refreshes both cookies and
 * redirects back, or to sign-in when the refresh fails. Without `returnTo` (the client
 * middleware's `fetch`) it answers `{ expiresAt }`, or 401. A failed refresh leaves the cookies
 * alone, unless the token is too large for a browser. With refresh token rotation, two tabs
 * refreshing at once see one fail, and clearing would undo the other's fresh cookies. A new sign-in replaces them.
 * A request another site caused (`Sec-Fetch-Site: cross-site` or `same-site`) never rotates the
 * cookies and answers like a failed refresh, except a cross-site top-level GET navigation (a link
 * from webmail or chat: `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`). That,
 * `same-origin`, `none` (a typed URL) and no header (a non-browser client) go ahead.
 */
export const authnServerRoutesRefresh = async (
	c: Context,
	authn: AuthnState,
): Promise<Response> => {
	const returnTo = c.req.query("returnTo");
	const expiresAt = requestRefused(c) ? undefined : await refreshRun(c, authn);
	if (returnTo === undefined) {
		return expiresAt === undefined
			? c.body(null, 401)
			: c.json({ expiresAt }, 200);
	}
	const safeReturnTo = authnReturnToSafe(returnTo);
	return expiresAt === undefined
		? c.redirect(
				sharedUrlPathCreate({
					path: "/auth/sign-in",
					query: { returnTo: safeReturnTo },
				}),
				302,
			)
		: c.redirect(safeReturnTo, 302);
};
