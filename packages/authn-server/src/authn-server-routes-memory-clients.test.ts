import {
	authnMemoryAuthorizationCreate,
	authnMemoryTokenFetch,
} from "@n8io/baseline-authn";
import { authnTestSignIn } from "@n8io/baseline-authn/testing";
import { describe, expect, it } from "vitest";
import { authnServerTestAppCreate } from "./authn-server-test-app.ts";
import {
	authnServerTestOrigin,
	authnServerTestSecret,
} from "./authn-server-test-helpers.ts";

// The memory issuer's clients in @n8io/baseline-authn, against the real routes: what a script or an
// integration test does to a served Project, with its fetch routed to an in-process app.
const appServe = async () => {
	const { app } = await authnServerTestAppCreate();
	const requests: Request[] = [];
	const fetchApp = async (
		input: string | URL | Request,
		init?: RequestInit,
	) => {
		const request = new Request(input, init);
		requests.push(request.clone());
		return app.request(request);
	};
	return { app, fetchApp, requests };
};

describe("authnMemoryTokenFetch at the routes", () => {
	it("fetches a client token the API accepts, sending the app's Origin", async () => {
		const { app, fetchApp, requests } = await appServe();

		const fetched = await authnMemoryTokenFetch({
			baseUrl: authnServerTestOrigin,
			clientId: "feed",
			fetch: fetchApp,
			scopes: ["foo:read"],
		});
		const res = await app.request(
			new URL("/api/v1/me", authnServerTestOrigin).href,
			{
				headers: { Authorization: fetched.authorization },
			},
		);

		expect(requests[0]?.headers.get("origin")).toBe(authnServerTestOrigin);
		expect(await res.json()).toStrictEqual({
			id: "feed",
			kind: "client",
			scopes: ["foo:read"],
		});
	});

	it("passes on the routes' refusal", async () => {
		const { fetchApp } = await appServe();

		await expect(
			authnMemoryTokenFetch({
				baseUrl: authnServerTestOrigin,
				clientId: "nobody",
				fetch: fetchApp,
			}),
		).rejects.toThrow('answered 401 {"error":"invalid_client"}');
	});
});

describe("authnMemoryAuthorizationCreate at the routes", () => {
	it("keeps an Authorization value the API accepts", async () => {
		const { app, fetchApp } = await appServe();
		const authorization = authnMemoryAuthorizationCreate({
			baseUrl: authnServerTestOrigin,
			clientId: "feed",
			fetch: fetchApp,
		});
		const res = await app.request(
			new URL("/api/v1/me", authnServerTestOrigin).href,
			{
				headers: { Authorization: await authorization() },
			},
		);

		expect(await res.json()).toStrictEqual({
			id: "feed",
			kind: "client",
			scopes: ["foo:read", "foo:update"],
		});
	});
});

describe("authnTestSignIn at the routes", () => {
	it("signs in through the memory issuer's form, for the API and the pages", async () => {
		const { app, fetchApp } = await appServe();

		const signedIn = await authnTestSignIn({
			baseUrl: authnServerTestOrigin,
			fetch: fetchApp,
			secret: authnServerTestSecret,
			who: "dev-admin",
		});
		const api = await app.request(
			new URL("/api/v1/me", authnServerTestOrigin).href,
			{
				headers: { Authorization: signedIn.authorization },
			},
		);
		const page = await app.request(
			new URL("/foos", authnServerTestOrigin).href,
			{
				headers: { Cookie: signedIn.cookie },
			},
		);

		expect(signedIn.cookie).toContain("__Secure-authn-refresh=");
		expect(await api.json()).toMatchObject({
			id: "dev-admin",
			scopes: ["foo:delete", "foo:update"],
		});
		expect(await page.json()).toMatchObject({ actor: { id: "dev-admin" } });
	});

	it("throws when the secret is not the server's", async () => {
		const { fetchApp } = await appServe();

		await expect(
			authnTestSignIn({
				baseUrl: authnServerTestOrigin,
				fetch: fetchApp,
				secret: Buffer.alloc(32, 9).toString("base64url"),
				who: "dev-user",
			}),
		).rejects.toThrow(
			"authnTestSignIn: the access cookie did not open with secret",
		);
	});
});
