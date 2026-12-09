import type { AuthnState } from "@n8io/baseline-authn/adapter";
import { authnTokenExpiresAt } from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";
import { authnServerCookieGet } from "./authn-server-cookie.ts";

// Another tab may have refreshed already; its cookie is then fresh and needs no grant.
export const authnServerRoutesAccessFreshFor = async ({
	authn,
	c,
	minimumMs,
}: {
	authn: AuthnState;
	c: Context;
	minimumMs: number;
}): Promise<number | undefined> => {
	const accessToken = await authnServerCookieGet({
		c,
		key: authn.cookieKey,
		name: "access",
	});
	// Read `exp` before verifying, so an expiring token costs no JWKS lookup. An absent or
	// unreadable cookie has none, and is never fresh.
	const token = accessToken ?? "";
	const expiresAt = authnTokenExpiresAt(token) ?? 0;
	if (expiresAt - Date.now() < minimumMs) return undefined;
	const verified = await authn.verify(token);
	return verified.status === "valid" ? verified.expiresAt : undefined;
};
