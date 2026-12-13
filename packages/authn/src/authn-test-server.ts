import type { Actor } from "./actor.ts";
import {
	type AuthnCookieName,
	authnCookieNames,
	authnCookieSeal,
	authnCookieSettings,
} from "./authn-cookie.ts";
import { authnCreate } from "./authn-create.ts";
import { authnState } from "./authn-state.ts";
import { authnTestMemoryOptions } from "./authn-test-helpers.ts";
import type {
	Authn,
	AuthnMemoryIssuer,
	AuthnOptions,
	AuthnState,
} from "./authn-types.ts";

// A memory stand-in for a served Project: the part of its HTTP surface that the clients in this
// Package call (`POST /auth/token`, `POST /auth/sign-in`, `GET /api/v1/whoami`), built on this
// Package's own issuer and cookies. The real routes are @n8io/baseline-authn-server's; its tests run
// these clients against them.

const cookieLine = async ({
	key,
	name,
	value,
}: {
	key: Uint8Array;
	name: AuthnCookieName;
	value: string;
}): Promise<string> => {
	const { maxAge, path } = authnCookieSettings[name];
	const sealed = await authnCookieSeal({ key, name, value });
	return `${authnCookieNames[name]}=${sealed}; Max-Age=${maxAge}; Path=${path}; HttpOnly; Secure; SameSite=Lax`;
};

const tokenAnswer = async (
	issuer: AuthnMemoryIssuer,
	form: URLSearchParams,
): Promise<Response> => {
	const client = issuer.clients.find(
		(entry) => entry.id === form.get("client_id"),
	);
	if (client === undefined) {
		return Response.json({ error: "invalid_client" }, { status: 401 });
	}
	const asked = form.get("scope");
	const scopes = asked === null ? client.scopes : asked.split(" ");
	if (!scopes.every((scope) => client.scopes.includes(scope))) {
		return Response.json({ error: "invalid_scope" }, { status: 400 });
	}
	const { accessToken } = await issuer.tokensCreate({
		id: client.id,
		kind: "client",
		scopes,
	});
	return Response.json({
		access_token: accessToken,
		expires_in: issuer.accessTtlSeconds,
		token_type: "Bearer",
	});
};

const signInAnswer = async ({
	form,
	issuer,
	state,
}: {
	form: URLSearchParams;
	issuer: AuthnMemoryIssuer;
	state: AuthnState;
}): Promise<Response> => {
	const user = issuer.users.find((entry) => entry.id === form.get("who"));
	if (user === undefined) return new Response(null, { status: 400 });
	const { accessToken, refreshToken = "" } = await issuer.tokensCreate({
		id: user.id,
		kind: "user",
		scopes: user.scopes,
	});
	const headers = new Headers({ Location: "/" });
	const key = state.cookieKey;
	headers.append(
		"Set-Cookie",
		await cookieLine({ key, name: "refresh", value: refreshToken }),
	);
	headers.append(
		"Set-Cookie",
		await cookieLine({ key, name: "access", value: accessToken }),
	);
	return new Response(null, { headers, status: 302 });
};

const whoamiAnswer = async (
	state: AuthnState,
	request: Request,
): Promise<Response> => {
	const token = /^Bearer (\S+)$/.exec(
		request.headers.get("Authorization") ?? "",
	)?.[1];
	const verified = token === undefined ? undefined : await state.verify(token);
	if (verified !== undefined && verified.status !== "valid") {
		return Response.json({ code: "AuthnInvalid" }, { status: 401 });
	}
	const actor: Actor | null = verified?.actor ?? null;
	return Response.json({ actor });
};

/** What `authnTestServerCreate` returns: `app.request` answers as the served Project would. */
export type AuthnTestServer = {
	app: {
		request: (
			input: string | URL | Request,
			init?: RequestInit,
		) => Promise<Response>;
	};
	authn: Authn;
};

/** A served Project on the memory issuer of `options` (default `authnTestMemoryOptions`), in memory. */
export const authnTestServerCreate = async (
	options: AuthnOptions = authnTestMemoryOptions,
): Promise<AuthnTestServer> => {
	const authn = await authnCreate(options);
	const state = authnState(authn, "authnTestServerCreate");
	const { issuer } = state;
	if (issuer.kind !== "memory") {
		throw new TypeError("authnTestServerCreate: issuerUrl must be memory://");
	}
	const request = async (
		input: string | URL | Request,
		init?: RequestInit,
	): Promise<Response> => {
		const req = new Request(input, init);
		const route = `${req.method} ${new URL(req.url).pathname}`;
		if (route === "POST /auth/token") {
			return tokenAnswer(issuer, new URLSearchParams(await req.text()));
		}
		if (route === "POST /auth/sign-in") {
			const form = new URLSearchParams(await req.text());
			return signInAnswer({ form, issuer, state });
		}
		if (route === "GET /api/v1/whoami") return whoamiAnswer(state, req);
		return new Response(null, { status: 404 });
	};
	return { app: { request }, authn };
};
