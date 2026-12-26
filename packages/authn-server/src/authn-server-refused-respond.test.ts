import type { AuthnOptions } from "@n8io/baseline-authn";
import {
	authnTestIdpOrigin,
	authnTestOidcProviderCreate,
	authnTestTokenCreate,
} from "@n8io/baseline-authn/testing";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import type { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { authnServerTestAppCreate } from "./authn-server-test-app.ts";
import {
	authnServerTestCookieJarCreate,
	authnServerTestMemoryOptions,
	authnServerTestOrigin,
} from "./authn-server-test-helpers.ts";
import type { AuthnServerRefusedRespond } from "./index.ts";

const urlCreate = (path: string, query: Record<string, string> = {}): string =>
	new URL(sharedUrlPathCreate({ path, query }), authnServerTestOrigin).href;

const noAccessRespond: AuthnServerRefusedRespond = (c, { reason, returnTo }) =>
	c.redirect(
		sharedUrlPathCreate({ path: "/no-access", query: { reason, returnTo } }),
	);

const refuseAll: AuthnOptions = {
	...authnServerTestMemoryOptions,
	actorLookup: async () => ({ refused: "no-account" }),
};

const memorySignIn = (app: Hono) =>
	app.request(urlCreate("/auth/sign-in"), {
		body: new URLSearchParams({ returnTo: "/foos", who: "dev-user" }),
		headers: { Origin: authnServerTestOrigin },
		method: "POST",
	});

// Signs in through the OIDC code flow, with the cookies the browser then holds.
const oidcSignIn = async (
	refusedRespond: AuthnServerRefusedRespond | null = null,
) => {
	const provider = await authnTestOidcProviderCreate({ clientId: "app" });
	const { app } = await authnServerTestAppCreate(
		{
			...refuseAll,
			audience: "api",
			clientId: "app",
			fetch: async (input, init) =>
				provider.app.fetch(new Request(input, init)),
			issuerUrl: authnTestIdpOrigin,
		},
		{ refusedRespond },
	);
	const jar = authnServerTestCookieJarCreate();
	const started = await app.request(
		urlCreate("/auth/sign-in", { returnTo: "/foos" }),
	);
	jar.store(started);
	const authorizeUrl = started.headers.get("Location") ?? "";
	const res = await app.request(
		urlCreate("/auth/callback", {
			code: provider.authorize(authorizeUrl),
			iss: authnTestIdpOrigin,
			state: new URL(authorizeUrl).searchParams.get("state") ?? "",
		}),
		{ headers: { Cookie: jar.header() } },
	);
	jar.store(res);
	return { jar, res };
};

describe("a person the app's actorLookup turns away", () => {
	it("sees the sign-in failed page when the app supplies none, and holds no cookie", async () => {
		const { jar, res } = await oidcSignIn();

		expect(res.status).toBe(403);
		expect(await res.text()).toContain("Sign-in failed");
		expect(jar.header()).toBe("");
	});

	it("gets the app's own answer, with the reason and the page they asked for", async () => {
		const { jar, res } = await oidcSignIn(noAccessRespond);

		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe(
			"/no-access?reason=no-account&returnTo=%2Ffoos",
		);
		expect(jar.header()).toBe("");
	});

	it("gets the same answer from the memory issuer's sign-in", async () => {
		const { app } = await authnServerTestAppCreate(refuseAll, {
			refusedRespond: noAccessRespond,
		});
		const res = await memorySignIn(app);
		const jar = authnServerTestCookieJarCreate();
		jar.store(res);

		expect(res.headers.get("Location")).toBe(
			"/no-access?reason=no-account&returnTo=%2Ffoos",
		);
		expect(jar.header()).toBe("");
	});

	it("gets 403 AuthnRefused on the API, which signing in again would not change", async () => {
		const { app, authn } = await authnServerTestAppCreate(refuseAll);
		const token = await authnTestTokenCreate({
			actor: { id: "u1", kind: "user", scopes: [] },
			authn,
		});
		const res = await app.request(urlCreate("/api/v1/whoami"), {
			headers: { Authorization: `Bearer ${token}` },
		});

		expect(res.status).toBe(403);
		expect(await res.json()).toMatchObject({ code: "AuthnRefused" });
	});

	it("is signed out and sent to sign-in when turned away after signing in", async () => {
		let refused = false;
		const { app } = await authnServerTestAppCreate({
			...authnServerTestMemoryOptions,
			actorLookup: async ({ actor }) =>
				refused ? { refused: "account-closed" } : actor,
		});
		const jar = authnServerTestCookieJarCreate();
		jar.store(await memorySignIn(app));
		refused = true;
		const res = await app.request(urlCreate("/foos"), {
			headers: { Cookie: jar.header() },
		});
		jar.store(res);

		expect(res.headers.get("Location")).toBe("/auth/sign-in?returnTo=%2Ffoos");
		expect(jar.header()).toBe("");
	});
});
