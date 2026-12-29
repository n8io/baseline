import {
	type AuthnOidcIssuer,
	type AuthnSignInPrompt,
	type AuthnState,
	authnRequestUrlPublic,
} from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";
import { z } from "zod";
import {
	authnServerCookieClear,
	authnServerCookieGet,
	authnServerCookieSet,
} from "./authn-server-cookie.ts";
import { authnServerLoggerDefault as logger } from "./authn-server-logger-default.ts";
import type { AuthnServerRefusedRespond } from "./authn-server-refused-respond.ts";
import { authnServerRoutesTokensStore } from "./authn-server-routes-tokens.ts";
import { authnServerSignInPageFailed } from "./authn-server-sign-in-page.ts";

const FlowState = z.object({
	codeVerifier: z.string(),
	nonce: z.string(),
	prompt: z.enum(["login", "select_account"]).optional(),
	returnTo: z.string(),
	state: z.string(),
});

const callbackPath = "/auth/callback";

export const authnServerRoutesSignInStart = async ({
	authn,
	c,
	issuer,
	promptRefused,
	returnTo,
}: {
	authn: AuthnState;
	c: Context;
	issuer: AuthnOidcIssuer;
	/** The prompt the provider has just refused. */
	promptRefused?: AuthnSignInPrompt | null;
	returnTo: string;
}): Promise<Response> => {
	const signedOut = await authnServerCookieGet({
		c,
		key: authn.cookieKey,
		name: "signedOut",
	});
	const { flow, url } = await issuer.signInStart(
		authnRequestUrlPublic(authn.origin, callbackPath).href,
		{
			accountSelect: signedOut !== undefined && signedOut !== "invalid",
			promptRefused: promptRefused ?? null,
		},
	);
	const flowStore = (flowReturnTo: string): Promise<boolean> =>
		authnServerCookieSet({
			c,
			key: authn.cookieKey,
			name: "flow",
			value: JSON.stringify({ ...flow, returnTo: flowReturnTo }),
		});
	// A returnTo too long for the cookie is dropped, so sign-in still works.
	if (!(await flowStore(returnTo))) await flowStore("/");
	return c.redirect(url, 302);
};

export const authnServerRoutesSignInCallback = async ({
	authn,
	c,
	issuer,
	refusedRespond,
}: {
	authn: AuthnState;
	c: Context;
	issuer: AuthnOidcIssuer;
	refusedRespond: AuthnServerRefusedRespond;
}): Promise<Response> => {
	const flowCookie = await authnServerCookieGet({
		c,
		key: authn.cookieKey,
		name: "flow",
	});
	authnServerCookieClear(c, "flow");
	const flow =
		flowCookie === undefined || flowCookie === "invalid"
			? undefined
			: FlowState.safeParse(JSON.parse(flowCookie)).data;
	if (flow === undefined) return c.html(authnServerSignInPageFailed("/"), 400);
	const callbackUrl = authnRequestUrlPublic(authn.origin, callbackPath);
	callbackUrl.search = new URL(c.req.url).search;
	const finished = await issuer.signInFinish({ callbackUrl, flow });
	if (finished.status === "prompt-refused") {
		return authnServerRoutesSignInStart({
			authn,
			c,
			issuer,
			promptRefused: finished.prompt,
			returnTo: flow.returnTo,
		});
	}
	if (finished.status === "refused") {
		logger().warn(
			{ err: finished.error, "http.route": callbackPath },
			"Sign-in refused by the provider; the user sees the sign-in failed page",
		);
		return c.html(authnServerSignInPageFailed(flow.returnTo), 400);
	}
	const stored = await authnServerRoutesTokensStore({
		c,
		authn,
		tokens: finished.tokens,
	});
	if (stored.status === "refused") {
		return refusedRespond(c, {
			reason: stored.reason,
			returnTo: flow.returnTo,
		});
	}
	if (stored.status !== "valid") {
		return c.html(authnServerSignInPageFailed(flow.returnTo), 400);
	}
	authnServerCookieClear(c, "signedOut");
	return c.redirect(flow.returnTo, 302);
};
