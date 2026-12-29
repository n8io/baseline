import { spawnSync } from "node:child_process";
import {
	type AuthnTestOidcProvider,
	authnTestIdpOrigin,
	authnTestOidcProviderCreate,
} from "@n8io/baseline-authn/testing";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import type { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import { authnServerTestAppCreate } from "./authn-server-test-app.ts";
import { authnServerTestFlowCookieExpect } from "./authn-server-test-flow-cookie-expect.ts";
import {
	type AuthnServerTestCookieJar,
	authnServerTestActorFromClaims,
	authnServerTestCookieJarCreate,
	authnServerTestExpiresAtRead,
	authnServerTestOrigin,
	authnServerTestPageBodyRead,
	authnServerTestSecret,
	authnServerTestSetCookieLine,
} from "./authn-server-test-helpers.ts";

const expectEndSessionOnly = (res: Response): void => {
	expect(provider.revoked).toStrictEqual([]);
	expect(
		res.headers
			.get("Location")
			?.startsWith(new URL("/logout", authnTestIdpOrigin).href),
	).toBe(true);
};

const signInRefusedExpect = async (): Promise<void> => {
	const { app } = await authnServerTestAppCreate(oidcOptions);
	const { res } = await signIn(app);

	expect(res.status).toBe(400);
	expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeUndefined();
};

let provider: AuthnTestOidcProvider;

// The provider's fetch: authn sends its discovery, key set, token and revocation requests here.
const providerFetch = (input: string | URL | Request, init?: RequestInit) => {
	if (provider.options.down)
		return Promise.reject(new TypeError("fetch failed"));
	return Promise.resolve(provider.app.fetch(new Request(input, init)));
};

const oidcOptions = {
	actorFromClaims: authnServerTestActorFromClaims,
	audience: "api",
	clientId: "app-client",
	clientSecret: "app-secret",
	fetch: providerFetch,
	issuerUrl: authnTestIdpOrigin,
	origin: authnServerTestOrigin,
	secret: authnServerTestSecret,
};

// What the error handler logged for a 500, as [fields, message].
let errorsLogged: unknown[][] = [];
const errorLogger = {
	error: (...args: unknown[]) => {
		errorsLogged.push(args);
	},
};

beforeEach(async () => {
	provider = await authnTestOidcProviderCreate({
		clientId: oidcOptions.clientId,
	});
	errorsLogged = [];
});

// Provider tokens last 10 minutes and the access cookie is no longer fresh with under a minute
// left, so a refresh goes to the provider. A provider that issues 30 s tokens makes every
// cookie it signs that old at once.
const accessNearlySpent = () => {
	provider.options.accessTtl = "30s";
};

// An app URL, its query built with URLSearchParams.
const appUrl = (path: string, query: Record<string, string>): string =>
	new URL(sharedUrlPathCreate({ path, query }), authnServerTestOrigin).href;

const signInStart = async (app: Hono, returnTo = "/foos") => {
	const jar = authnServerTestCookieJarCreate();
	const res = await app.request(appUrl("/auth/sign-in", { returnTo }));
	jar.store(res);
	return { authorizeUrl: res.headers.get("Location") ?? "", jar, res };
};

const signIn = async (app: Hono, sub = "user-1", returnTo = "/foos") => {
	const { authorizeUrl, jar } = await signInStart(app, returnTo);
	const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
	const code = provider.authorize(authorizeUrl, sub);
	const res = await app.request(
		appUrl("/auth/callback", { code, state, iss: authnTestIdpOrigin }),
		{ headers: { Cookie: jar.header() } },
	);
	jar.store(res);
	return { jar, res };
};

describe("OIDC sign-in", () => {
	it("has no client-credentials endpoint: the provider issues machine tokens", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await app.request(
			new URL("/auth/token", authnServerTestOrigin).href,
			{
				body: new URLSearchParams({
					client_id: "feed",
					grant_type: "client_credentials",
				}),
				method: "POST",
			},
		);

		expect(res.status).toBe(404);
	});

	it("redirects to the provider with PKCE, state, nonce and offline_access", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { authorizeUrl, res } = await signInStart(app);
		const params = new URL(authorizeUrl).searchParams;

		expect(res.status).toBe(302);
		expect(
			authorizeUrl.startsWith(new URL("/authorize?", authnTestIdpOrigin).href),
		).toBe(true);
		expect(params.get("client_id")).toBe("app-client");
		expect(params.get("response_type")).toBe("code");
		expect(params.get("code_challenge_method")).toBe("S256");
		expect(params.get("code_challenge")).toMatch(/^[\w-]{43}$/);
		expect(params.get("state")).toBeTruthy();
		expect(params.get("nonce")).toBeTruthy();
		expect(params.get("scope")).toBe("openid offline_access");
		expect(params.get("redirect_uri")).toBe(
			new URL("/auth/callback", authnServerTestOrigin).href,
		);
	});

	it("scopes the flow cookie to /auth/callback for 10 minutes", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { res } = await signInStart(app);
		const line = authnServerTestSetCookieLine(res, "__Secure-authn-flow");

		authnServerTestFlowCookieExpect(line);
	});

	it("passes authorizeParams, such as an audience", async () => {
		const { app } = await authnServerTestAppCreate({
			...oidcOptions,
			authorizeParams: { audience: "https://api.example" },
		});
		const { authorizeUrl } = await signInStart(app);

		expect(new URL(authorizeUrl).searchParams.get("audience")).toBe(
			"https://api.example",
		);
	});

	it("builds the redirect_uri on the configured origin, whatever Host or X-Forwarded-Proto say", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await app.request("http://evil.example/auth/sign-in", {
			headers: { Host: "evil.example", "X-Forwarded-Proto": "http" },
		});

		expect(
			new URL(res.headers.get("Location") ?? "").searchParams.get(
				"redirect_uri",
			),
		).toBe(new URL("/auth/callback", authnServerTestOrigin).href);
	});

	it("exchanges the code, sets both cookies, clears the flow cookie and returns", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar, res } = await signIn(app);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/foos");
		expect(authnServerTestSetCookieLine(res, "__Secure-authn-flow")).toMatch(
			/Max-Age=0/,
		);
		const page = await app.request(
			new URL("/foos", authnServerTestOrigin).href,
			{
				headers: { Cookie: jar.header() },
			},
		);
		expect((await authnServerTestPageBodyRead(page)).actor).toStrictEqual({
			id: "user-1",
			kind: "user",
			scopes: ["foo:read"],
		});
	});

	it("signs in and lands on / when returnTo is too long for the flow cookie", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { res } = await signIn(app, "user-1", `/${"a".repeat(5000)}`);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/");
	});

	it("shows the failure page when state does not match", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { authorizeUrl, jar } = await signInStart(app);
		const code = provider.authorize(authorizeUrl);
		const res = await app.request(
			appUrl("/auth/callback", { code, state: "wrong" }),
			{
				headers: { Cookie: jar.header() },
			},
		);

		expect(res.status).toBe(400);
		expect(await res.text()).toContain("Sign-in failed");
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeUndefined();
	});

	it("shows the failure page when the provider refuses", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { authorizeUrl, jar } = await signInStart(app);
		const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
		const res = await app.request(
			appUrl("/auth/callback", { error: "access_denied", state }),
			{ headers: { Cookie: jar.header() } },
		);

		expect(res.status).toBe(400);
		expect(await res.text()).not.toContain("access_denied");
	});

	it("shows the failure page without the flow cookie", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await app.request(
			new URL("/auth/callback?code=x&state=y", authnServerTestOrigin).href,
		);

		expect(res.status).toBe(400);
	});

	it("refuses an access token for another audience", async () => {
		provider.options.accessAudience = "someone-else";
		await signInRefusedExpect();
	});

	it("clears an earlier user's refresh cookie when the new sign-in gets none", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		provider.options.noRefreshToken = true;
		const { authorizeUrl, jar: secondJar } = await signInStart(app);
		const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
		const code = provider.authorize(authorizeUrl, "user-2");
		const res = await app.request(
			appUrl("/auth/callback", { code, state, iss: authnTestIdpOrigin }),
			{ headers: { Cookie: `${jar.header()}; ${secondJar.header()}` } },
		);

		expect(res.status).toBe(302);
		expect(authnServerTestSetCookieLine(res, "__Secure-authn-refresh")).toMatch(
			/Max-Age=0/,
		);
	});
});

describe("OIDC bearer tokens", () => {
	it("verifies a provider token through the remote JWKS", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await app.request(
			new URL("/api/v1/me", authnServerTestOrigin).href,
			{
				headers: { Authorization: `Bearer ${await provider.accessToken()}` },
			},
		);

		expect(await res.json()).toStrictEqual({
			id: "user-1",
			kind: "user",
			scopes: ["foo:read"],
		});
	});

	it.each([
		[
			"cannot be reached",
			() => {
				provider.options.down = true;
			},
		],
		[
			"answers 503",
			() => {
				provider.options.jwksFails = true;
			},
		],
	])(
		"answers 500, not 401, when the provider's JWKS %s",
		async (_, breakJwks) => {
			const { app } = await authnServerTestAppCreate(oidcOptions, {
				errorLogger,
			});
			const token = await provider.accessToken();
			breakJwks();
			const res = await app.request(
				new URL("/api/v1/whoami", authnServerTestOrigin).href,
				{
					headers: { Authorization: `Bearer ${token}` },
				},
			);

			expect(res.status).toBe(500);
			expect(errorsLogged).toHaveLength(1);
		},
	);
});

const refreshGet = ({
	app,
	jar,
	query = "",
}: {
	app: Hono;
	jar: AuthnServerTestCookieJar;
	query?: string;
}) =>
	app.request(new URL(`/auth/refresh${query}`, authnServerTestOrigin).href, {
		headers: { Cookie: jar.header() },
	});

describe("OIDC refresh", () => {
	it("refreshes with the refresh token and stores the rotated one", async () => {
		accessNearlySpent();
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const before = [...provider.refreshTokens];
		const res = await refreshGet({ app, jar, query: "?returnTo=%2Ffoos" });
		jar.store(res);

		expect(res.headers.get("Location")).toBe("/foos");
		expect(provider.refreshTokens.has(before[0] ?? "")).toBe(false);
		expect(provider.refreshTokens.size).toBe(1);
		const rotated = [...provider.refreshTokens];
		expect((await refreshGet({ app, jar })).status).toBe(200);
		expect(provider.refreshTokens.has(rotated[0] ?? "")).toBe(false);
	});

	it("answers without a grant while the access cookie has over a minute left", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const before = [...provider.refreshTokens];
		const res = await refreshGet({ app, jar });

		expect(res.status).toBe(200);
		expect(await authnServerTestExpiresAtRead(res)).toBeGreaterThan(
			Date.now() + 60_000,
		);
		expect([...provider.refreshTokens]).toStrictEqual(before);
	});

	it("keeps the refresh token when the provider does not rotate", async () => {
		provider.options.rotate = false;
		accessNearlySpent();
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const first = await refreshGet({ app, jar });
		jar.store(first);
		const second = await refreshGet({ app, jar });

		expect(first.status).toBe(200);
		expect(
			authnServerTestSetCookieLine(first, "__Secure-authn-refresh"),
		).toBeDefined();
		expect(second.status).toBe(200);
	});

	it("sends the user to sign-in when the provider refuses, leaving the cookies to another tab", async () => {
		accessNearlySpent();
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		provider.refreshTokens.clear();
		const res = await refreshGet({ app, jar, query: "?returnTo=%2Ffoos" });

		expect(res.headers.get("Location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
		expect(res.headers.getSetCookie()).toStrictEqual([]);
	});

	it("keeps the rotated refresh token when checking the new access token fails", async () => {
		accessNearlySpent();
		const { app: signedInAt } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(signedInAt);
		// Another Server has not fetched the provider's key set yet, so verifying the new token does.
		const { app } = await authnServerTestAppCreate(oidcOptions, {
			errorLogger,
		});
		provider.options.jwksFails = true;
		const res = await refreshGet({ app, jar, query: "?returnTo=%2Ffoos" });

		expect(res.status).toBe(500);
		expect(provider.refreshTokens.size).toBe(1);
		expect(authnServerTestSetCookieLine(res, "__Secure-authn-refresh")).toMatch(
			/Max-Age=2592000/,
		);
	});

	it.each([
		[
			"cannot be reached",
			() => {
				provider.options.down = true;
			},
		],
		[
			"answers an OAuth error with a 5xx status",
			() => {
				provider.app.fetch = async () =>
					Response.json({ error: "temporarily_unavailable" }, { status: 503 });
			},
		],
	])(
		"answers 500 rather than signing out when the provider %s",
		async (_, breakProvider) => {
			accessNearlySpent();
			const { app } = await authnServerTestAppCreate(oidcOptions, {
				errorLogger,
			});
			const { jar } = await signIn(app);
			breakProvider();
			const res = await refreshGet({ app, jar, query: "?returnTo=%2Ffoos" });

			expect(res.status).toBe(500);
			expect(
				authnServerTestSetCookieLine(res, "__Secure-authn-refresh"),
			).toBeUndefined();
			expect(errorsLogged).toHaveLength(1);
		},
	);
});

describe("OIDC sign-out", () => {
	it("revokes the refresh token, clears both cookies and redirects to end_session", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const refreshToken = [...provider.refreshTokens][0];
		const res = await app.request(
			new URL("/auth/sign-out", authnServerTestOrigin).href,
			{
				headers: { Cookie: jar.header() },
				method: "POST",
			},
		);
		const location = new URL(res.headers.get("Location") ?? "");

		expect(provider.revoked).toStrictEqual([refreshToken]);
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toMatch(
			/Max-Age=0/,
		);
		expect(authnServerTestSetCookieLine(res, "__Secure-authn-refresh")).toMatch(
			/Max-Age=0/,
		);
		expect(`${location.origin}${location.pathname}`).toBe(
			new URL("/logout", authnTestIdpOrigin).href,
		);
		expect(location.searchParams.get("client_id")).toBe("app-client");
		expect(location.searchParams.get("post_logout_redirect_uri")).toBe(
			new URL("/", authnServerTestOrigin).href,
		);
	});

	it("still signs out locally when revocation fails", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		provider.options.revokeFails = true;
		const res = await app.request(
			new URL("/auth/sign-out", authnServerTestOrigin).href,
			{
				headers: { Cookie: jar.header() },
				method: "POST",
			},
		);

		expect(res.status).toBe(302);
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toMatch(
			/Max-Age=0/,
		);
	});
});

describe("authnCreate with a provider", () => {
	it("throws when the provider cannot be discovered, stopping startup", async () => {
		provider.options.down = true;

		await expect(authnServerTestAppCreate(oidcOptions)).rejects.toThrow();
	});

	it("refuses authnTestTokenCreate", async () => {
		const { authnTestTokenCreate } = await import(
			"@n8io/baseline-authn/testing"
		);
		const { authn } = await authnServerTestAppCreate(oidcOptions);

		await expect(
			authnTestTokenCreate({
				actor: { id: "x", kind: "user", scopes: [] },
				authn,
			}),
		).rejects.toThrow("memory://");
	});
});

describe("OIDC sign-in, edges", () => {
	const callbackWith = async ({
		app,
		cookie,
		query,
	}: {
		app: Hono;
		cookie: string;
		query: Record<string, string>;
	}) =>
		app.request(appUrl("/auth/callback", query), {
			headers: { Cookie: cookie },
		});

	it("answers 400 with a way back to / when the flow cookie cannot be opened", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await callbackWith({
			app,
			cookie: "__Secure-authn-flow=garbage",
			query: { code: "x", state: "y" },
		});

		expect(res.status).toBe(400);
		expect(await res.text()).toContain("returnTo=%2F");
	});

	it("answers 400 with a way back to / without a flow cookie", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await callbackWith({
			app,
			cookie: "",
			query: { code: "x", state: "y" },
		});

		expect(await res.text()).toContain('href="/auth/sign-in?returnTo=%2F"');
	});

	it("sends the user back to sign-in for the page they wanted when the provider refuses", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { authorizeUrl, jar } = await signInStart(app, "/foos?tab=2");
		const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
		const res = await callbackWith({
			app,
			cookie: jar.header(),
			query: { error: "access_denied", state },
		});

		expect(await res.text()).toContain("returnTo=%2Ffoos%3Ftab%3D2");
	});

	it("refuses a code exchange that returns no ID token", async () => {
		provider.options.noIdToken = true;
		await signInRefusedExpect();
	});

	it("answers 500, not a failure page, when the provider cannot be reached for the code", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions, {
			errorLogger,
		});
		const { authorizeUrl, jar } = await signInStart(app);
		const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
		const code = provider.authorize(authorizeUrl);
		provider.options.down = true;
		const res = await callbackWith({
			app,
			cookie: jar.header(),
			query: { code, iss: authnTestIdpOrigin, state },
		});

		expect(res.status).toBe(500);
		expect(errorsLogged).toHaveLength(1);
	});
});

describe("OIDC refresh, edges", () => {
	it("answers 401 for the client's fetch when there is no refresh cookie", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await app.request(
			new URL("/auth/refresh", authnServerTestOrigin).href,
		);

		expect(res.status).toBe(401);
	});

	it("answers 401 for the client's fetch when the refresh cookie cannot be opened", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await app.request(
			new URL("/auth/refresh", authnServerTestOrigin).href,
			{
				headers: { Cookie: "__Secure-authn-refresh=garbage" },
			},
		);

		expect(res.status).toBe(401);
	});

	it("tells caches not to keep the client's answer", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const res = await app.request(
			new URL("/auth/refresh", authnServerTestOrigin).href,
			{
				headers: { Cookie: jar.header() },
			},
		);

		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
	});
});

describe("OIDC sign-out, edges", () => {
	const signOut = (app: Hono, cookie: string) =>
		app.request(new URL("/auth/sign-out", authnServerTestOrigin).href, {
			headers: { Cookie: cookie },
			method: "POST",
		});

	it("asks the provider to revoke it as a refresh token", async () => {
		const sent: string[] = [];
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const original = provider.app.fetch.bind(provider.app);
		provider.app.fetch = async (request: Request) => {
			if (new URL(request.url).pathname === "/revoke") {
				sent.push(await request.clone().text());
			}
			return original(request);
		};
		await signOut(app, jar.header());

		expect(new URLSearchParams(sent[0]).get("token_type_hint")).toBe(
			"refresh_token",
		);
	});

	it("revokes nothing without a refresh cookie, yet still ends the provider's session", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await signOut(app, "");

		expectEndSessionOnly(res);
	});

	it("revokes nothing when the refresh cookie cannot be opened", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const res = await signOut(app, "__Secure-authn-refresh=garbage");

		expect(provider.revoked).toStrictEqual([]);
		expect(res.status).toBe(302);
	});

	it("does not call a provider that has no revocation endpoint", async () => {
		provider.options.noRevocation = true;
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const res = await signOut(app, jar.header());

		expectEndSessionOnly(res);
	});

	it("goes home when the provider has no end-session endpoint, cookies cleared", async () => {
		provider.options.noEndSession = true;
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar } = await signIn(app);
		const res = await signOut(app, jar.header());

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/");
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toMatch(
			/Max-Age=0/,
		);
		expect(provider.revoked).toHaveLength(1);
	});
});

describe("OIDC sign-in after a sign-out", () => {
	// Signs in, signs out, and reads the prompt the next sign-in asks the provider for.
	const setup = async (
		options: { authorizeParams?: { prompt: string } } = {},
	) => {
		const { app } = await authnServerTestAppCreate({
			...oidcOptions,
			...options,
		});
		const { jar } = await signIn(app);
		jar.store(
			await app.request(new URL("/auth/sign-out", authnServerTestOrigin).href, {
				headers: { Cookie: jar.header() },
				method: "POST",
			}),
		);
		const start = async () => {
			const res = await app.request(appUrl("/auth/sign-in", {}), {
				headers: { Cookie: jar.header() },
			});
			jar.store(res);
			return res.headers.get("Location") ?? "";
		};
		const finish = async (authorizeUrl: string) => {
			const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
			const code = provider.authorize(authorizeUrl);
			jar.store(
				await app.request(
					appUrl("/auth/callback", { code, state, iss: authnTestIdpOrigin }),
					{ headers: { Cookie: jar.header() } },
				),
			);
		};
		// The provider sends the browser back with an error in place of a code.
		const refuse = async (
			authorizeUrl: string,
			answer: { error?: string; state?: string } = {},
		) => {
			const res = await app.request(
				appUrl("/auth/callback", {
					error: "invalid_request",
					iss: authnTestIdpOrigin,
					state: new URL(authorizeUrl).searchParams.get("state") ?? "",
					...answer,
				}),
				{ headers: { Cookie: jar.header() } },
			);
			jar.store(res);
			return res;
		};
		return { finish, refuse, start };
	};
	const promptOf = (authorizeUrl: string) =>
		new URL(authorizeUrl).searchParams.get("prompt");

	it("asks which account to use until someone signs in, when the provider keeps its own session", async () => {
		provider.options.noEndSession = true;
		const { finish, start } = await setup();

		expect(promptOf(await start())).toBe("select_account");
		const second = await start();
		expect(promptOf(second)).toBe("select_account");
		await finish(second);
		expect(promptOf(await start())).toBeNull();
	});

	it("keeps the prompt the app's authorizeParams set", async () => {
		provider.options.noEndSession = true;
		const { start } = await setup({ authorizeParams: { prompt: "login" } });

		expect(promptOf(await start())).toBe("login");
	});

	it("asks for a login, then for nothing, when the provider refuses each prompt", async () => {
		provider.options.noEndSession = true;
		const { finish, refuse, start } = await setup();

		const login = await refuse(await start());
		expect(login.status).toBe(302);
		const loginUrl = login.headers.get("Location") ?? "";
		expect(promptOf(loginUrl)).toBe("login");
		const plain = await refuse(loginUrl);
		expect(plain.status).toBe(302);
		const plainUrl = plain.headers.get("Location") ?? "";
		expect(new URL(plainUrl).origin).toBe(authnTestIdpOrigin);
		expect(promptOf(plainUrl)).toBeNull();
		expect((await refuse(plainUrl)).status).toBe(400);

		await finish((await refuse(await start())).headers.get("Location") ?? "");
		expect(promptOf(await start())).toBeNull();
	});

	it("starts no second sign-in for another error or another sign-in's state", async () => {
		provider.options.noEndSession = true;
		const { refuse, start } = await setup();

		const denied = await refuse(await start(), { error: "access_denied" });
		expect(denied.status).toBe(400);
		const forged = await refuse(await start(), { state: "another" });
		expect(forged.status).toBe(400);
	});

	it("asks for a login when the provider lists its prompts without select_account", async () => {
		provider.options.noEndSession = true;
		const { fetch } = provider.app;
		provider.app.fetch = async (request) => {
			const res = await fetch(request);
			if (!request.url.endsWith("/openid-configuration")) return res;
			return Response.json(
				Object.assign({}, await res.json(), {
					prompt_values_supported: ["none", "login", "consent"],
				}),
			);
		};
		const { start } = await setup();

		expect(promptOf(await start())).toBe("login");
	});

	it("asks nothing when the provider ended its session", async () => {
		const { start } = await setup();

		expect(promptOf(await start())).toBeNull();
	});
});

describe("authnCreate with a provider that advertises no key set", () => {
	it("throws, stopping startup", async () => {
		provider.options.noJwksUri = true;

		await expect(authnServerTestAppCreate(oidcOptions)).rejects.toThrow(
			"authnCreate: the issuer advertises no jwks_uri",
		);
	});
});

// Sealed, this is past the 4,096 bytes a browser keeps for one cookie.
const oversized = "u".repeat(4_000);

// A whole OIDC sign-in in a child process: the Package's logger writes straight to fd 1.
const oversizedSignInScript = `
import { authnTestIdpOrigin, authnTestOidcProviderCreate } from "@n8io/baseline-authn/testing";
import { authnServerTestAppCreate } from "./src/authn-server-test-app.ts";
import { authnServerTestCookieJarCreate } from "./src/authn-server-test-helpers.ts";

const options = ${JSON.stringify(oidcOptions)};
const provider = await authnTestOidcProviderCreate({ clientId: options.clientId });
const { app } = await authnServerTestAppCreate({
	...options,
	actorFromClaims: (claims) => ({ id: claims.sub, kind: "user", scopes: [] }),
	fetch: (input, init) => provider.app.fetch(new Request(input, init)),
});
const jar = authnServerTestCookieJarCreate();
const start = await app.request(new URL("/auth/sign-in", options.origin).href);
jar.store(start);
const authorizeUrl = start.headers.get("Location");
const url = new URL("/auth/callback", options.origin);
url.searchParams.set("code", provider.authorize(authorizeUrl, ${JSON.stringify(oversized)}));
url.searchParams.set("state", new URL(authorizeUrl).searchParams.get("state"));
url.searchParams.set("iss", authnTestIdpOrigin);
await app.request(url.href, { headers: { Cookie: jar.header() } });
`;

describe("OIDC cookies too large for a browser", () => {
	// The refresh grant answers with `tokens` in place of the provider's own.
	const refreshAnswers = (tokens: () => Promise<Record<string, string>>) => {
		const { fetch } = provider.app;
		provider.app.fetch = async (request) =>
			new URL(request.url).pathname === "/token" &&
			(await request.clone().text()).includes("grant_type=refresh_token")
				? Response.json({ token_type: "Bearer", ...(await tokens()) })
				: fetch(request);
	};

	it("answers the sign-in failed page at the callback and keeps no cookie", async () => {
		const { app } = await authnServerTestAppCreate(oidcOptions);
		const { jar, res } = await signIn(app, oversized);

		expect(res.status).toBe(400);
		expect(await res.text()).toContain("Sign-in failed");
		expect(jar.header()).toBe("");
	});

	it("logs one warn at the callback", () => {
		const child = spawnSync(
			process.execPath,
			["--input-type=module", "-e", oversizedSignInScript],
			{
				cwd: new URL("..", import.meta.url),
				encoding: "utf8",
				env: { ...process.env, LOG_LEVEL: "warn" },
			},
		);

		expect(child.stderr).toBe("");
		expect(child.status).toBe(0);
		expect(child.stdout.trim().split("\n")).toStrictEqual([
			expect.stringContaining(
				"Sign-in cookie too large for a browser to keep; signing the user out",
			),
		]);
	});

	it.each([
		[
			"access token",
			async () => ({ access_token: await provider.accessToken(oversized) }),
		],
		[
			"refresh token",
			async () => ({
				access_token: await provider.accessToken(),
				refresh_token: oversized,
			}),
		],
	])(
		"answers 401, or sign-in, when a refreshed %s is too large",
		async (_, tokens) => {
			accessNearlySpent();
			const { app } = await authnServerTestAppCreate(oidcOptions);
			const { jar } = await signIn(app);
			refreshAnswers(tokens);
			const fetched = await refreshGet({ app, jar });
			const page = await refreshGet({ app, jar, query: "?returnTo=%2Ffoos" });

			expect(fetched.status).toBe(401);
			expect(page.headers.get("Location")).toBe(
				"/auth/sign-in?returnTo=%2Ffoos",
			);
			jar.store(page);
			expect(jar.header()).toBe("");
		},
	);
});
