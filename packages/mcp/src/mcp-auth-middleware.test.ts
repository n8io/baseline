import { randomBytes } from "node:crypto";
import {
	type Actor,
	type AuthnOptions,
	authnCreate,
} from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { McpAuthRules } from "./index.ts";
import { mcpAuthMiddlewareCreate } from "./index.ts";

const secret = randomBytes(32).toString("base64url");
const origin = "https://app.localhost";
const rules: McpAuthRules = {
	audience: "https://app.localhost/mcp",
	authorizationServers: ["https://issuer.example"],
	resource: "https://app.localhost/mcp",
	scopes: ["foo:read"],
};
const reader: Actor = { id: "u1", kind: "user", scopes: ["foo:read"] };

// Two memory issuers with one secret differ only in the audience they sign and accept.
const authnFor = (
	audience: string,
	actorLookup: AuthnOptions["actorLookup"] = null,
) =>
	authnCreate({
		actorLookup,
		actorFromClaims: (claims) => ({
			id: String(claims["sub"]),
			kind: "user",
			scopes: String(claims["scope"] ?? "")
				.split(" ")
				.filter(Boolean),
		}),
		audience,
		clientId: "test",
		clientSecret: "test",
		issuerUrl: "memory://",
		memoryIssuerAllowed: true,
		origin,
		secret,
	});

const appCreate = async (scopes?: readonly string[]) => {
	const mcp = await authnFor(rules.audience);
	const api = await authnFor("https://app.localhost/api");
	const app = new Hono();
	app.use(
		"/mcp",
		mcpAuthMiddlewareCreate({ authn: mcp, rules, scopes: scopes ?? null }),
	);
	app.get("/mcp", (c) => c.json(c.var.mcpActor));
	return {
		mcpAuthn: mcp,
		apiToken: () => authnTestTokenCreate({ actor: reader, authn: api }),
		app,
		mcpToken: (actor: Actor = reader) =>
			authnTestTokenCreate({ actor, authn: mcp }),
	};
};

const bearer = (token: string): RequestInit => ({
	headers: { Authorization: `Bearer ${token}` },
});

const challenge =
	'resource_metadata="https://app.localhost/.well-known/oauth-protected-resource/mcp"';

describe("mcpAuthMiddlewareCreate", () => {
	it("challenges a request with no token", async () => {
		const { app } = await appCreate();
		const res = await app.request("/mcp");

		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toBe(`Bearer ${challenge}`);
	});

	it("refuses a token minted for the API's audience", async () => {
		const { apiToken, app } = await appCreate();
		const res = await app.request("/mcp", bearer(await apiToken()));

		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toBe(
			`Bearer error="invalid_token", ${challenge}`,
		);
	});

	it("refuses a malformed token", async () => {
		const { app } = await appCreate();
		const res = await app.request("/mcp", bearer("nonsense"));

		expect(res.status).toBe(401);
	});

	it("lets a token for its own audience through as the Actor", async () => {
		const { app, mcpToken } = await appCreate();
		const res = await app.request("/mcp", bearer(await mcpToken()));

		expect(res.status).toBe(200);
		expect(await res.json()).toStrictEqual(reader);
	});

	it("answers 403 insufficient_scope when a required scope is missing", async () => {
		const { app, mcpToken } = await appCreate(["foo:write"]);
		const res = await app.request("/mcp", bearer(await mcpToken()));

		expect(res.status).toBe(403);
		expect(res.headers.get("WWW-Authenticate")).toBe(
			`Bearer error="insufficient_scope", scope="foo:write", ${challenge}`,
		);
	});

	it("lets a token that holds the required scopes through", async () => {
		const { app, mcpToken } = await appCreate(["foo:read"]);
		const res = await app.request("/mcp", bearer(await mcpToken()));

		expect(res.status).toBe(200);
	});

	it("answers 401 invalid_token for an expired token", async () => {
		const { app, mcpAuthn } = await appCreate();
		const token = await authnTestTokenCreate({
			actor: reader,
			authn: mcpAuthn,
			expiresInSeconds: -60,
		});
		const res = await app.request("/mcp", bearer(token));

		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toContain(
			'error="invalid_token"',
		);
	});

	it("treats a non-Bearer scheme as no token", async () => {
		const { app, mcpToken } = await appCreate();
		const res = await app.request("/mcp", {
			headers: { Authorization: `Basic ${await mcpToken()}` },
		});

		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toBe(`Bearer ${challenge}`);
	});

	it("accepts a lowercase scheme and extra spaces", async () => {
		const { app, mcpToken } = await appCreate();
		const res = await app.request("/mcp", {
			headers: { Authorization: `bearer   ${await mcpToken()}` },
		});

		expect(res.status).toBe(200);
	});

	it("refuses two tokens in one header", async () => {
		const { app, mcpToken } = await appCreate();
		const token = await mcpToken();
		const res = await app.request("/mcp", {
			headers: { Authorization: `Bearer ${token} ${token}` },
		});

		expect(res.status).toBe(401);
	});

	it("throws when the Authn is for another audience", async () => {
		const api = await authnFor("https://app.localhost/api");

		expect(() => mcpAuthMiddlewareCreate({ authn: api, rules })).toThrow(
			'mcpAuthMiddlewareCreate: authn audience must equal rules.audience "https://app.localhost/mcp", found "https://app.localhost/api"',
		);
	});

	it("throws a TypeError for rules it cannot serve", async () => {
		const authn = await authnFor(rules.audience);

		expect(() =>
			mcpAuthMiddlewareCreate({
				authn,
				rules: { ...rules, authorizationServers: [] },
			}),
		).toThrow(
			"mcpAuthMiddlewareCreate: authorizationServers needs at least one issuer",
		);
	});

	it("answers a missing token with the unauthorized body", async () => {
		const { app } = await appCreate();
		const res = await app.request("/mcp");

		expect(await res.json()).toStrictEqual({ error: "unauthorized" });
	});

	it("answers a bad token with the invalid_token body", async () => {
		const { app } = await appCreate();
		const res = await app.request("/mcp", bearer("nonsense"));

		expect(await res.json()).toStrictEqual({ error: "invalid_token" });
	});

	it("answers a missing scope with the insufficient_scope body", async () => {
		const { app, mcpToken } = await appCreate(["foo:write"]);
		const res = await app.request("/mcp", bearer(await mcpToken()));

		expect(await res.json()).toStrictEqual({ error: "insufficient_scope" });
	});

	it("needs every required scope, not one of them", async () => {
		const { app, mcpToken } = await appCreate(["foo:read", "foo:write"]);
		const res = await app.request("/mcp", bearer(await mcpToken()));

		expect(res.status).toBe(403);
		expect(res.headers.get("WWW-Authenticate")).toContain(
			'scope="foo:read foo:write"',
		);
	});

	it("reads the scheme only at the start of the header", async () => {
		const { app, mcpToken } = await appCreate();
		const res = await app.request("/mcp", {
			headers: { Authorization: `x Bearer ${await mcpToken()}` },
		});

		expect(res.status).toBe(401);
	});

	it("refuses an Authn that did not come from authnCreate and names the caller", () => {
		expect(() =>
			mcpAuthMiddlewareCreate({
				authn: Object.create(null),
				rules,
			}),
		).toThrow("mcpAuthMiddlewareCreate: authn must come from authnCreate");
	});

	it("answers 403 with no challenge for a person the app turned away", async () => {
		const authn = await authnFor(rules.audience, async () => ({
			refused: "no-account",
		}));
		const app = new Hono();
		app.use("/mcp", mcpAuthMiddlewareCreate({ authn, rules }));
		const token = await authnTestTokenCreate({ actor: reader, authn });
		const res = await app.request("/mcp", bearer(token));

		expect(res.status).toBe(403);
		expect(await res.json()).toStrictEqual({ error: "access_denied" });
		expect(res.headers.get("WWW-Authenticate")).toBeNull();
	});
});
