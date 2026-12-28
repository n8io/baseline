import {
	type AuthnMemoryIssuer,
	type AuthnState,
	authnReturnToSafe,
} from "@n8io/baseline-authn/adapter";
import type { Context } from "hono";
import { z } from "zod";
import type { AuthnServerRefusedRespond } from "./authn-server-refused-respond.ts";
import { authnServerRoutesTokensStore } from "./authn-server-routes-tokens.ts";
import { authnServerSignInPageFailed } from "./authn-server-sign-in-page.ts";

const MemorySignIn = z.object({
	returnTo: z.string().optional(),
	who: z.string(),
});

export const authnServerRoutesMemorySignIn = async ({
	authn,
	c,
	issuer,
	refusedRespond,
}: {
	authn: AuthnState;
	c: Context;
	issuer: AuthnMemoryIssuer;
	refusedRespond: AuthnServerRefusedRespond;
}): Promise<Response> => {
	const form = MemorySignIn.safeParse(await c.req.parseBody());
	const user =
		form.data && issuer.users.find((entry) => entry.id === form.data.who);
	if (form.data === undefined || user === undefined) return c.body(null, 400);
	const tokens = await issuer.tokensCreate({
		id: user.id,
		kind: "user",
		scopes: user.scopes,
	});
	const returnTo = authnReturnToSafe(form.data.returnTo);
	const stored = await authnServerRoutesTokensStore({ c, authn, tokens });
	if (stored.status === "refused") {
		return refusedRespond(c, { reason: stored.reason, returnTo });
	}
	if (stored.status === "oversized") {
		return c.html(authnServerSignInPageFailed(returnTo), 400);
	}
	if (stored.status !== "valid") {
		throw new TypeError(
			"authn: actorFromClaims rejected a memory issuer token",
		);
	}
	return c.redirect(returnTo, 302);
};

const TokenRequest = z.object({
	client_id: z.string(),
	grant_type: z.string(),
	scope: z.string().optional(),
});

const tokenError = (
	c: Context,
	error:
		| "invalid_client"
		| "invalid_request"
		| "invalid_scope"
		| "unsupported_grant_type",
): Response => c.json({ error }, error === "invalid_client" ? 401 : 400);

/**
 * `POST /auth/token`, the memory issuer's client-credentials grant: a form with
 * `grant_type=client_credentials`, `client_id` and an optional space-separated `scope`, which must
 * be a subset of the client's (default all of them). No client secret: development and test only.
 */
export const authnServerRoutesMemoryToken = async ({
	c,
	issuer,
}: {
	c: Context;
	issuer: AuthnMemoryIssuer;
}): Promise<Response> => {
	const form = TokenRequest.safeParse(await c.req.parseBody());
	if (form.data === undefined) return tokenError(c, "invalid_request");
	if (form.data.grant_type !== "client_credentials") {
		return tokenError(c, "unsupported_grant_type");
	}
	const client = issuer.clients.find(
		(entry) => entry.id === form.data.client_id,
	);
	if (client === undefined) return tokenError(c, "invalid_client");
	const scopes =
		form.data.scope === undefined
			? client.scopes
			: form.data.scope.split(" ").filter(Boolean);
	if (!scopes.every((scope) => client.scopes.includes(scope))) {
		return tokenError(c, "invalid_scope");
	}
	const { accessToken } = await issuer.tokensCreate({
		id: client.id,
		kind: "client",
		scopes,
	});
	return c.json({
		access_token: accessToken,
		expires_in: issuer.accessTtlSeconds,
		token_type: "Bearer",
	});
};
