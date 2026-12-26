import type {
	AuthnState,
	AuthnTokens,
	AuthnVerified,
} from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";
import {
	authnServerCookieClear,
	authnServerCookieSet,
} from "./authn-server-cookie.ts";

/**
 * Writes the refresh cookie, then verifies the access token and writes the access cookie;
 * returns what verifying found. The refresh cookie goes first: the
 * provider may already have rotated it, so it must survive a verify that throws (an outage).
 * No refresh token clears the old one, so a new sign-in never inherits another's. A person the
 * app turned away keeps neither cookie.
 */
export const authnServerRoutesTokensStore = async ({
	authn,
	c,
	tokens,
}: {
	authn: AuthnState;
	c: Context;
	tokens: AuthnTokens;
}): Promise<AuthnVerified> => {
	if (tokens.refreshToken === undefined) authnServerCookieClear(c, "refresh");
	else
		await authnServerCookieSet({
			c,
			key: authn.cookieKey,
			name: "refresh",
			value: tokens.refreshToken,
		});
	const verified = await authn.verify(tokens.accessToken);
	if (verified.status === "refused") {
		authnServerCookieClear(c, "access");
		authnServerCookieClear(c, "refresh");
	}
	if (verified.status !== "valid") return verified;
	await authnServerCookieSet({
		c,
		key: authn.cookieKey,
		name: "access",
		value: tokens.accessToken,
	});
	return verified;
};
