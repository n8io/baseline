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
import { authnServerLoggerDefault as logger } from "./authn-server-logger-default.ts";

const sessionCookiesClear = (c: Context): void => {
	authnServerCookieClear(c, "access");
	authnServerCookieClear(c, "refresh");
};

const oversizedEnd = (c: Context): { status: "oversized" } => {
	sessionCookiesClear(c);
	logger().warn(
		"Sign-in cookie too large for a browser to keep; signing the user out",
	);
	return { status: "oversized" };
};

/**
 * Writes the refresh cookie, then verifies the access token and writes the access cookie;
 * returns what verifying found. The refresh cookie goes first: the
 * provider may already have rotated it, so it must survive a verify that throws (an outage).
 * No refresh token clears the old one, so a new sign-in never inherits another's. A person the
 * app turned away keeps neither cookie, nor does one whose token makes a cookie too large for a
 * browser (`"oversized"`, logged here).
 */
export const authnServerRoutesTokensStore = async ({
	authn,
	c,
	tokens,
}: {
	authn: AuthnState;
	c: Context;
	tokens: AuthnTokens;
}): Promise<AuthnVerified | { status: "oversized" }> => {
	if (tokens.refreshToken === undefined) authnServerCookieClear(c, "refresh");
	else if (
		!(await authnServerCookieSet({
			c,
			key: authn.cookieKey,
			name: "refresh",
			value: tokens.refreshToken,
		}))
	) {
		return oversizedEnd(c);
	}
	const verified = await authn.verify(tokens.accessToken);
	if (verified.status === "refused") sessionCookiesClear(c);
	if (verified.status !== "valid") return verified;
	const stored = await authnServerCookieSet({
		c,
		key: authn.cookieKey,
		name: "access",
		value: tokens.accessToken,
	});
	return stored ? verified : oversizedEnd(c);
};
