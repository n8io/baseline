import { type AuthnState, authnReturnToSafe } from "@n8io/baseline-authn";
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
	return tokens === undefined
		? undefined
		: authnServerRoutesTokensStore({ c, authn, tokens });
};

/**
 * `GET /auth/refresh?returnTo=…` (a page whose token is expiring) refreshes both cookies and
 * redirects back, or to sign-in when the refresh fails. Without `returnTo` (the client
 * middleware's `fetch`) it answers `{ expiresAt }`, or 401. A failed refresh leaves the cookies
 * alone: with refresh token rotation, two tabs refreshing at once see one fail, and clearing
 * would undo the other's fresh cookies. A new sign-in replaces them.
 */
export const authnServerRoutesRefresh = async (
	c: Context,
	authn: AuthnState,
): Promise<Response> => {
	const returnTo = c.req.query("returnTo");
	const expiresAt = await refreshRun(c, authn);
	if (returnTo === undefined) {
		return expiresAt === undefined
			? c.body(null, 401)
			: c.json({ expiresAt }, 200);
	}
	const safeReturnTo = authnReturnToSafe(returnTo);
	return expiresAt === undefined
		? c.redirect(
				`/auth/sign-in?returnTo=${encodeURIComponent(safeReturnTo)}`,
				302,
			)
		: c.redirect(safeReturnTo, 302);
};
