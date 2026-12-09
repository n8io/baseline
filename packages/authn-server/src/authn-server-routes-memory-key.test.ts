import type { Actor, AuthnMemoryUser } from "@n8io/baseline-authn";
import { authnCookieKey, authnCookieOpen } from "@n8io/baseline-authn/adapter";
import {
	authnTestSignIn,
	authnTestTokenCreate,
} from "@n8io/baseline-authn/testing";
import { generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { authnServerTestAppCreate } from "./authn-server-test-app.ts";
import { authnServerTestCookieForge } from "./authn-server-test-forge.ts";
import {
	authnServerTestCookieJarCreate,
	authnServerTestMemoryOptions,
	authnServerTestOrigin,
	authnServerTestPageBodyRead,
	authnServerTestSecret,
	authnServerTestSetCookieLine,
} from "./authn-server-test-helpers.ts";

const admin: Actor = {
	id: "dev-admin",
	kind: "user",
	scopes: ["foo:delete", "foo:update"],
};

const whoami = async (
	app: Awaited<ReturnType<typeof authnServerTestAppCreate>>["app"],
	token: string,
) => {
	const res = await app.request(
		new URL("/api/v1/whoami", authnServerTestOrigin).href,
		{
			headers: { Authorization: `Bearer ${token}` },
		},
	);
	return { body: (await res.json()) as { actor: Actor | null }, res };
};

// A Server's fetch: every sign-in goes to a fresh app with the same secret.
const fetchApp = async (input: string | URL | Request, init?: RequestInit) =>
	(await authnServerTestAppCreate()).app.request(new Request(input, init));

describe("the memory issuer's key", () => {
	it("is the same at every Server with the same secret, so each verifies the other's tokens", async () => {
		const first = await authnServerTestAppCreate();
		const second = await authnServerTestAppCreate();
		const token = await authnTestTokenCreate({
			actor: admin,
			authn: first.authn,
		});

		const { body, res } = await whoami(second.app, token);

		expect(res.status).toBe(200);
		expect(body.actor).toStrictEqual(admin);
	});

	it("refreshes at a second Server a session signed in at the first", async () => {
		const { cookie } = await authnTestSignIn({
			fetch: fetchApp,
			secret: authnServerTestSecret,
			baseUrl: authnServerTestOrigin,
			who: "dev-admin",
		});
		const { app } = await authnServerTestAppCreate();
		// 20 minutes on, the access token has lapsed; the refresh cookie still holds.
		const lapsed = await authnServerTestCookieForge({
			actor: admin,
			expiresInSeconds: -5 * 60,
			keep: cookie,
		});

		const res = await app.request(
			new URL("/auth/refresh", authnServerTestOrigin).href,
			{
				headers: { Cookie: lapsed },
			},
		);

		expect(res.status).toBe(200);
		expect(authnServerTestSetCookieLine(res, "__Host-authn")).toBeDefined();
	});

	it("refreshes with the user's current scopes, and not at all once the user is gone", async () => {
		const { cookie } = await authnTestSignIn({
			fetch: fetchApp,
			secret: authnServerTestSecret,
			baseUrl: authnServerTestOrigin,
			who: "dev-admin",
		});
		const lapsed = await authnServerTestCookieForge({
			actor: admin,
			expiresInSeconds: -5 * 60,
			keep: cookie,
		});
		const refreshAt = async (memoryUsers: AuthnMemoryUser[]) => {
			const jar = authnServerTestCookieJarCreate();
			const { app } = await authnServerTestAppCreate({
				...authnServerTestMemoryOptions,
				memoryUsers,
			});
			const res = await app.request(
				new URL("/auth/refresh", authnServerTestOrigin).href,
				{
					headers: { Cookie: lapsed },
				},
			);
			jar.store(res);
			const page = await app.request(
				new URL("/foos", authnServerTestOrigin).href,
				{
					headers: { Cookie: jar.header() },
				},
			);
			return { page: await authnServerTestPageBodyRead(page), res };
		};

		const changed = await refreshAt([
			{ id: "dev-admin", name: "Dev admin", scopes: ["foo:read"] },
		]);
		const removed = await refreshAt([
			{ id: "dev-user", name: "Dev user", scopes: [] },
		]);

		expect(changed.page.actor?.scopes).toStrictEqual(["foo:read"]);
		expect(removed.res.status).toBe(401);
	});

	it("never accepts a refresh token as an access token, even with audienceClaim client_id", async () => {
		const { cookie } = await authnTestSignIn({
			fetch: fetchApp,
			secret: authnServerTestSecret,
			baseUrl: authnServerTestOrigin,
			who: "dev-admin",
		});
		const sealed = cookie
			.split("; ")
			.find((pair) => pair.startsWith("__Secure-authn-refresh="))
			?.split("=")[1];
		const refreshToken = await authnCookieOpen({
			key: authnCookieKey(authnServerTestSecret),
			name: "refresh",
			sealed: sealed ?? "",
		});
		const { app } = await authnServerTestAppCreate({
			...authnServerTestMemoryOptions,
			audienceClaim: "client_id",
		});

		expect((await whoami(app, refreshToken)).res.status).toBe(401);
	});

	it("refuses a token signed with another algorithm as invalid, never as an outage", async () => {
		const { app } = await authnServerTestAppCreate();
		const { privateKey } = await generateKeyPair("ES256");
		const token = await new SignJWT({ scope: "" })
			.setProtectedHeader({ alg: "ES256" })
			.setIssuer("memory://")
			.setSubject("dev-admin")
			.setAudience("dev")
			.setExpirationTime("5m")
			.sign(privateKey);

		expect((await whoami(app, token)).res.status).toBe(401);
	});
});
