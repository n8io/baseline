import type { Actor } from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { authnServerTestAppCreate } from "./authn-server-test-app.ts";
import { authnServerTestCookieForge } from "./authn-server-test-forge.ts";
import {
	authnServerTestAccessTokenRead,
	authnServerTestCookieJarCreate,
	authnServerTestExpiresAtRead,
	authnServerTestMemoryOptions,
	authnServerTestOrigin,
	authnServerTestPageBodyRead,
	authnServerTestSetCookieLine,
	authnServerTestWhoami,
	authnServerTestWhoamiBodyRead,
} from "./authn-server-test-helpers.ts";

type App = Awaited<ReturnType<typeof authnServerTestAppCreate>>["app"];

const tokenRequest = (app: App, form: Record<string, string>) =>
	app.request(new URL("/auth/token", authnServerTestOrigin).href, {
		body: new URLSearchParams(form),
		method: "POST",
	});

const whoami = authnServerTestWhoami;

const expiredRequest = async (method: string): Promise<Response> => {
	const { app } = await authnServerTestAppCreate();
	return app.request(new URL("/foos", authnServerTestOrigin).href, {
		headers: {
			Cookie: await authnServerTestCookieForge({
				actor: dev,
				expiresInSeconds: -60,
			}),
		},
		method,
	});
};

const signIn = async (who: string, returnTo = "/foos") => {
	const { app, authn } = await authnServerTestAppCreate();
	const jar = authnServerTestCookieJarCreate();
	const res = await app.request(
		new URL("/auth/sign-in", authnServerTestOrigin).href,
		{
			body: new URLSearchParams({ returnTo, who }),
			method: "POST",
		},
	);
	jar.store(res);
	const page = (path: string, init: RequestInit = {}) =>
		app.request(`${authnServerTestOrigin}${path}`, {
			...init,
			headers: { Cookie: jar.header() },
		});
	return { app, authn, jar, page, res };
};

const dev: Actor = { id: "dev-user", kind: "user", scopes: [] };
const admin: Actor = {
	id: "dev-admin",
	kind: "user",
	scopes: ["foo:delete", "foo:update"],
};

describe("memory issuer sign-in", () => {
	it("shows a dev page offering Dev user and Dev admin, keeping returnTo", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL(
				"/auth/sign-in?returnTo=%2Ffoos%3Fpage%3D2",
				authnServerTestOrigin,
			).href,
		);
		const html = await res.text();

		expect(res.status).toBe(200);
		expect(html).toContain("Dev user");
		expect(html).toContain("Dev admin");
		expect(html).toContain('name="returnTo" value="/foos?page=2"');
		// The app's CSP blocks inline styles.
		expect(html).not.toContain("style=");
		expect(res.headers.get("Cache-Control")).toBe("no-store");
	});

	it("answers the sign-in failed page for a user whose cookie would be too large", async () => {
		const id = "u".repeat(4_000);
		const { app } = await authnServerTestAppCreate({
			...authnServerTestMemoryOptions,
			memoryUsers: [{ id, name: "Big", scopes: [] }],
		});
		const res = await app.request(
			new URL("/auth/sign-in", authnServerTestOrigin).href,
			{ body: new URLSearchParams({ who: id }), method: "POST" },
		);

		expect(res.status).toBe(400);
		expect(await res.text()).toContain("Sign-in failed");
	});

	it("escapes returnTo in the page", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL(
				sharedUrlPathCreate({
					path: "/auth/sign-in",
					query: { returnTo: '/x"><script>' },
				}),
				authnServerTestOrigin,
			).href,
		);

		expect(await res.text()).not.toContain("<script>");
	});

	it("signs in a memoryUsers entry with its scopes through the verifier and actorFromClaims", async () => {
		const { page, res } = await signIn("dev-admin");

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/foos");
		const body = await authnServerTestPageBodyRead(await page("/foos"));
		expect(body.actor).toStrictEqual({
			id: "dev-admin",
			kind: "user",
			scopes: ["foo:delete", "foo:update"],
		});
		expect(body.expiresAt).toBeGreaterThan(Date.now() + 14 * 60_000);
	});

	it("signs in Dev user with no scopes", async () => {
		const { page } = await signIn("dev-user");

		expect(
			(await authnServerTestPageBodyRead(await page("/foos"))).actor,
		).toStrictEqual({
			id: "dev-user",
			kind: "user",
			scopes: [],
		});
	});

	it("never redirects to another site after sign-in", async () => {
		const { res } = await signIn("dev-user", "//evil.example/");

		expect(res.headers.get("Location")).toBe("/");
	});

	it("refuses an unknown choice", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL("/auth/sign-in", authnServerTestOrigin).href,
			{
				body: new URLSearchParams({ who: "root" }),
				method: "POST",
			},
		);

		expect(res.status).toBe(400);
	});
});

describe("cookies", () => {
	it("sets the access cookie on / and the refresh cookie on /auth, both HttpOnly, Secure and SameSite=Lax", async () => {
		const { res } = await signIn("dev-user");
		const access = authnServerTestSetCookieLine(res, "__Host-authn");
		const refresh = authnServerTestSetCookieLine(res, "__Secure-authn-refresh");

		expect(access).toMatch(/; Path=\/(;|$)/);
		expect(refresh).toMatch(/; Path=\/auth(;|$)/);
		for (const line of [access, refresh]) {
			expect(line).toContain("; HttpOnly");
			expect(line).toContain("; Secure");
			expect(line).toContain("; SameSite=Lax");
			expect(line).not.toContain("Domain=");
		}
	});

	it("encrypts the token, so the cookie never holds the JWT", async () => {
		const { authn, jar } = await signIn("dev-user");
		const token = await authnTestTokenCreate({
			actor: { id: "dev-user", kind: "user", scopes: [] },
			authn,
		});

		expect(jar.get("__Host-authn")?.split(".")).toHaveLength(5);
		expect(jar.get("__Host-authn")).not.toContain(token.split(".")[0]);
	});

	it("rejects a refresh cookie moved into the access cookie", async () => {
		const { app, jar } = await signIn("dev-user");
		const res = await app.request(
			new URL("/foos", authnServerTestOrigin).href,
			{
				headers: {
					Cookie: `__Host-authn=${jar.get("__Secure-authn-refresh")}`,
				},
			},
		);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
	});
});

describe("authnServerMiddlewareCreate with the cookie", () => {
	it("leaves the actor undefined without a cookie and never rejects", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(new URL("/foos", authnServerTestOrigin).href);

		expect(res.status).toBe(200);
		expect(await res.json()).toStrictEqual({ actor: null, expiresAt: null });
	});

	it("clears both cookies and redirects to sign-in for an invalid cookie, never anonymous", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL("/foos?page=2", authnServerTestOrigin).href,
			{
				headers: { Cookie: "__Host-authn=forged" },
			},
		);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe(
			"/auth/sign-in?returnTo=%2Ffoos%3Fpage%3D2",
		);
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toMatch(
			/Max-Age=0/,
		);
		expect(authnServerTestSetCookieLine(res, "__Secure-authn-refresh")).toMatch(
			/Max-Age=0/,
		);
	});

	it("treats a cookie from another AUTHN_SECRET as invalid", async () => {
		const { jar } = await signIn("dev-user");
		const { app } = await authnServerTestAppCreate({
			...(await import("./authn-server-test-helpers.ts"))
				.authnServerTestMemoryOptions,
			secret: Buffer.alloc(32, 9).toString("base64url"),
		});
		const res = await app.request(
			new URL("/foos", authnServerTestOrigin).href,
			{
				headers: { Cookie: jar.header() },
			},
		);

		expect(res.headers.get("Location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
	});

	it("answers a React Router data request with its document-redirect signal", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL("/foos.data?_routes=root", authnServerTestOrigin).href,
			{
				headers: { Cookie: "__Host-authn=forged" },
			},
		);

		expect(res.status).toBe(204);
		expect(res.headers.get("X-Remix-Redirect")).toBe(
			"/auth/sign-in?returnTo=%2Ffoos",
		);
		expect(res.headers.get("X-Remix-Reload-Document")).toBe("true");
	});

	it("redirects a page GET with an expiring token to /auth/refresh", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL("/foos?page=2", authnServerTestOrigin).href,
			{
				// A token with 5 s left, as one 15 minutes old would have.
				headers: {
					Cookie: await authnServerTestCookieForge({
						actor: dev,
						expiresInSeconds: 5,
					}),
				},
			},
		);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe(
			"/auth/refresh?returnTo=%2Ffoos%3Fpage%3D2",
		);
	});

	it("redirects a page GET with an expired token to /auth/refresh", async () => {
		const res = await expiredRequest("GET");

		expect(res.headers.get("Location")).toBe("/auth/refresh?returnTo=%2Ffoos");
	});

	it("sends a post with an expired token to sign-in", async () => {
		const res = await expiredRequest("POST");

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toMatch(
			/Max-Age=0/,
		);
	});

	it("never reads the cookie on the API", async () => {
		const { app, jar } = await signIn("dev-user");
		const res = await app.request(
			new URL("/api/v1/whoami", authnServerTestOrigin).href,
			{
				headers: { Cookie: jar.header() },
			},
		);

		expect(await res.json()).toStrictEqual({ actor: null });
	});
});

describe("/auth/refresh", () => {
	it("refreshes both cookies and redirects back to returnTo", async () => {
		const { app, jar, page } = await signIn("dev-admin");
		// The access token has lapsed; the refresh cookie still holds.
		const res = await app.request(
			new URL("/auth/refresh?returnTo=%2Ffoos", authnServerTestOrigin).href,
			{
				headers: {
					Cookie: await authnServerTestCookieForge({
						actor: admin,
						expiresInSeconds: -60,
						keep: jar.header(),
					}),
				},
			},
		);
		jar.store(res);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/foos");
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeDefined();
		expect(
			authnServerTestSetCookieLine(res, "__Secure-authn-refresh"),
		).toBeDefined();
		const body = await authnServerTestPageBodyRead(await page("/foos"));
		expect(body.actor?.id).toBe("dev-admin");
		expect(body.expiresAt).toBeGreaterThan(Date.now() + 14 * 60_000);
	});

	it("answers the client's fetch with the new expiry", async () => {
		const { page } = await signIn("dev-user");
		const res = await page("/auth/refresh");

		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await authnServerTestExpiresAtRead(res)).toBeGreaterThan(Date.now());
	});

	it("answers the client's fetch 401 without a refresh cookie", async () => {
		const { app } = await authnServerTestAppCreate();

		expect(
			(await app.request(new URL("/auth/refresh", authnServerTestOrigin).href))
				.status,
		).toBe(401);
	});

	it("redirects to sign-in when there is no refresh token", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await app.request(
			new URL("/auth/refresh?returnTo=%2Ffoos", authnServerTestOrigin).href,
		);

		expect(res.headers.get("Location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
	});

	// The access token has lapsed; the refresh cookie still holds, so only the guard stops a rotation.
	const lapsedRefresh = async (
		site: string | undefined,
		{
			headers = {},
			method = "GET",
			query = "",
		}: {
			headers?: Record<string, string>;
			method?: string;
			query?: string;
		} = {},
	) => {
		const { app, jar } = await signIn("dev-admin");
		return app.request(
			new URL(`/auth/refresh${query}`, authnServerTestOrigin).href,
			{
				headers: {
					Cookie: await authnServerTestCookieForge({
						actor: admin,
						expiresInSeconds: -60,
						keep: jar.header(),
					}),
					...(site === undefined ? {} : { "Sec-Fetch-Site": site }),
					...headers,
				},
				method,
			},
		);
	};

	it.each(["cross-site", "same-site"])(
		"does not rotate the cookies on a %s request",
		async (site) => {
			const fetched = await lapsedRefresh(site);
			const navigated = await lapsedRefresh(site, {
				query: "?returnTo=%2Ffoos",
			});

			expect(fetched.status).toBe(401);
			expect(fetched.headers.get("Set-Cookie")).toBeNull();
			expect(navigated.status).toBe(302);
			expect(navigated.headers.get("Location")).toBe(
				"/auth/sign-in?returnTo=%2Ffoos",
			);
			expect(navigated.headers.get("Set-Cookie")).toBeNull();
		},
	);

	const navigation = {
		"Sec-Fetch-Dest": "document",
		"Sec-Fetch-Mode": "navigate",
	};

	it("rotates the cookies on a cross-site top-level GET navigation", async () => {
		const res = await lapsedRefresh("cross-site", {
			headers: navigation,
			query: "?returnTo=%2Ffoos",
		});

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/foos");
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeDefined();
		expect(
			authnServerTestSetCookieLine(res, "__Secure-authn-refresh"),
		).toBeDefined();
	});

	it.each([
		["a cross-site iframe", "cross-site", "navigate", "iframe", "GET"],
		["a cross-site object", "cross-site", "navigate", "object", "GET"],
		["a cross-site fetch", "cross-site", "cors", "empty", "GET"],
		["a cross-site image", "cross-site", "no-cors", "image", "GET"],
		["a cross-site non-navigation", "cross-site", "cors", "document", "GET"],
		["a cross-site HEAD", "cross-site", "navigate", "document", "HEAD"],
		["a same-site navigation", "same-site", "navigate", "document", "GET"],
	])(
		"does not rotate the cookies on %s",
		async (_name, site, mode, dest, method) => {
			const res = await lapsedRefresh(site, {
				headers: { "Sec-Fetch-Dest": dest, "Sec-Fetch-Mode": mode },
				method,
				query: "?returnTo=%2Ffoos",
			});

			expect(res.headers.get("Location")).toBe(
				"/auth/sign-in?returnTo=%2Ffoos",
			);
			expect(res.headers.get("Set-Cookie")).toBeNull();
		},
	);

	it.each(["same-origin", "none", undefined])(
		"rotates the cookies on a request with Sec-Fetch-Site %s",
		async (site) => {
			const res = await lapsedRefresh(site);

			expect(res.status).toBe(200);
			expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeDefined();
		},
	);

	it("never redirects to another site", async () => {
		const { page } = await signIn("dev-user");

		expect(
			(
				await page("/auth/refresh?returnTo=https%3A%2F%2Fevil.example")
			).headers.get("Location"),
		).toBe("/");
	});
});

describe("/auth/sign-out", () => {
	it("clears both cookies and redirects home on POST", async () => {
		const { page } = await signIn("dev-user");
		const res = await page("/auth/sign-out", { method: "POST" });

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe("/");
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toMatch(
			/Max-Age=0; Path=\//,
		);
		expect(authnServerTestSetCookieLine(res, "__Secure-authn-refresh")).toMatch(
			/Max-Age=0; Path=\/auth/,
		);
	});

	it("is POST only", async () => {
		const { page } = await signIn("dev-user");

		expect((await page("/auth/sign-out")).status).toBe(404);
	});
});

describe("memory users", () => {
	it("lists each user with its scopes on the sign-in page, escaped", async () => {
		const { app } = await authnServerTestAppCreate({
			...authnServerTestMemoryOptions,
			memoryUsers: [
				{ id: "commish", name: "Commissioner <3", scopes: ["league:manage"] },
				{ id: "player", name: "Player", scopes: [] },
			],
		});
		const html = await (
			await app.request(new URL("/auth/sign-in", authnServerTestOrigin).href)
		).text();

		expect(html).toContain('name="who" value="commish"');
		expect(html).toContain("Commissioner &lt;3");
		expect(html).toContain("league:manage");
		expect(html).toContain('name="who" value="player"');
		expect(html).toContain("no scopes");
	});

	it("offers one Dev user without scopes when memoryUsers is not set", async () => {
		const { memoryUsers, ...options } = authnServerTestMemoryOptions;
		const { app } = await authnServerTestAppCreate(options);
		const html = await (
			await app.request(new URL("/auth/sign-in", authnServerTestOrigin).href)
		).text();

		expect(html.match(/name="who"/g)).toHaveLength(1);
		expect(html).toContain('value="dev-user"');
	});
});

describe("POST /auth/token, client credentials", () => {
	it("signs a client token with all of the client's scopes by default", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenRequest(app, {
			client_id: "feed",
			grant_type: "client_credentials",
		});
		const body: Record<string, unknown> = z
			.record(z.string(), z.unknown())
			.parse(await res.json());

		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toMatchObject({ expires_in: 900, token_type: "Bearer" });
		expect(
			(await whoami(app, String(body["access_token"]))).body.actor,
		).toStrictEqual({
			id: "feed",
			kind: "client",
			scopes: ["foo:read", "foo:update"],
		});
	});

	it("narrows to a requested subset of the client's scopes", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenRequest(app, {
			client_id: "feed",
			grant_type: "client_credentials",
			scope: "foo:read",
		});
		const accessToken = await authnServerTestAccessTokenRead(res);

		expect((await whoami(app, accessToken)).body.actor?.scopes).toStrictEqual([
			"foo:read",
		]);
	});

	it("answers 400 invalid_scope for a scope the client does not have", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenRequest(app, {
			client_id: "feed",
			grant_type: "client_credentials",
			scope: "foo:read foo:delete",
		});

		expect(res.status).toBe(400);
		expect(await res.json()).toStrictEqual({ error: "invalid_scope" });
	});

	it("answers 401 invalid_client for an unknown client, such as a user's id", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenRequest(app, {
			client_id: "dev-admin",
			grant_type: "client_credentials",
		});

		expect(res.status).toBe(401);
		expect(await res.json()).toStrictEqual({ error: "invalid_client" });
	});

	it("answers 400 unsupported_grant_type for another grant type", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenRequest(app, {
			client_id: "feed",
			grant_type: "password",
		});

		expect(res.status).toBe(400);
		expect(await res.json()).toStrictEqual({
			error: "unsupported_grant_type",
		});
	});
});

describe("memory token endpoint, request edges", () => {
	const tokenPost = async (
		app: Awaited<ReturnType<typeof authnServerTestAppCreate>>["app"],
		body: Record<string, string>,
	) =>
		app.request(new URL("/auth/token", authnServerTestOrigin).href, {
			body: new URLSearchParams(body),
			headers: { Origin: authnServerTestOrigin },
			method: "POST",
		});

	it("answers invalid_request when the form lacks a grant_type", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenPost(app, { client_id: "feed" });

		expect(res.status).toBe(400);
		expect(await res.json()).toStrictEqual({ error: "invalid_request" });
	});

	it("reads scopes split on runs of spaces", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenPost(app, {
			client_id: "feed",
			grant_type: "client_credentials",
			scope: "foo:read  foo:update",
		});

		expect(res.status).toBe(200);
	});

	it("issues a token with no scopes for an empty scope", async () => {
		const { app } = await authnServerTestAppCreate();
		const res = await tokenPost(app, {
			client_id: "feed",
			grant_type: "client_credentials",
			scope: "",
		});
		const accessToken = await authnServerTestAccessTokenRead(res);
		const whoami = await app.request(
			new URL("/api/v1/whoami", authnServerTestOrigin).href,
			{
				headers: { Authorization: `Bearer ${accessToken}` },
			},
		);

		expect(res.status).toBe(200);
		expect(
			(await authnServerTestWhoamiBodyRead(whoami)).actor?.scopes,
		).toStrictEqual([]);
	});
});

describe("memory sign-in when the Project's mapping refuses the user", () => {
	it("answers 500 rather than signing in", async () => {
		const logged: unknown[][] = [];
		const { app } = await authnServerTestAppCreate(
			{
				...authnServerTestMemoryOptions,
				actorFromClaims: () => JSON.parse("{}"),
			},
			{
				errorLogger: { error: (...args: unknown[]) => void logged.push(args) },
			},
		);
		const res = await app.request(
			new URL("/auth/sign-in", authnServerTestOrigin).href,
			{
				body: new URLSearchParams({ who: "dev-user" }),
				headers: { Origin: authnServerTestOrigin },
				method: "POST",
			},
		);

		expect(res.status).toBe(500);
		expect(logged).toHaveLength(1);
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeUndefined();
	});
});
