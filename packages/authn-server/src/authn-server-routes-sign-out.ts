import {
	type AuthnState,
	authnRequestUrlPublic,
} from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";
import {
	authnServerCookieClear,
	authnServerCookieGet,
} from "./authn-server-cookie.ts";
import { authnServerLoggerDefault as logger } from "./authn-server-logger-default.ts";

export const authnServerRoutesSignOut = async (
	c: Context,
	authn: AuthnState,
): Promise<Response> => {
	const refreshToken = await authnServerCookieGet({
		c,
		key: authn.cookieKey,
		name: "refresh",
	});
	authnServerCookieClear(c, "access");
	authnServerCookieClear(c, "refresh");
	const { issuer } = authn;
	if (issuer.kind === "memory") return c.redirect("/", 302);
	if (refreshToken !== undefined && refreshToken !== "invalid") {
		const revoked = await issuer.refreshTokenRevoke(refreshToken);
		if (revoked.status === "failed") {
			logger().warn(
				{ err: revoked.error, "http.route": "/auth/sign-out" },
				"Refresh token not revoked; signed out locally",
			);
		}
	}
	const endSession = issuer.signOutUrl(
		authnRequestUrlPublic(authn.origin, "/").href,
	);
	return c.redirect(endSession ?? "/", 302);
};
