import { randomBytes } from "node:crypto";
import { type Actor, authnCreate } from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { McpAuthRules } from "./index.ts";
import {
	mcpAuthMetadataCreate,
	mcpAuthMetadataPath,
	mcpAuthMiddlewareCreate,
} from "./index.ts";

const secret = randomBytes(32).toString("base64url");
const origin = "http://app.localhost";
const rules: McpAuthRules = {
	audience: "http://app.localhost/mcp",
	authorizationServers: ["https://issuer.example"],
	resource: "http://app.localhost/mcp",
	scopes: ["foo:read"],
};
const reader: Actor = { id: "u1", kind: "user", scopes: ["foo:read"] };

// Two memory issuers with one secret differ only in the audience they sign and accept.
const authnFor = (audience: string) =>
	authnCreate({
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
	const api = await authnFor("http://app.localhost/api");
	const app = new Hono();
	app.get(mcpAuthMetadataPath(rules), (c) =>
		c.json(mcpAuthMetadataCreate(rules)),
	);
	app.use(
		"/mcp",
		mcpAuthMiddlewareCreate({ authn: mcp, rules, scopes: scopes ?? null }),
	);
	app.get("/mcp", (c) => c.json(c.var.mcpActor));
	return {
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
	'resource_metadata="http://app.localhost/.well-known/oauth-protected-resource/mcp"';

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
});

describe("protected-resource metadata", () => {
	it("is served at the well-known path with the endpoint's path added", async () => {
		const { app } = await appCreate();
		const res = await app.request(mcpAuthMetadataPath(rules));

		expect(mcpAuthMetadataPath(rules)).toBe(
			"/.well-known/oauth-protected-resource/mcp",
		);
		expect(await res.json()).toStrictEqual({
			authorization_servers: ["https://issuer.example"],
			bearer_methods_supported: ["header"],
			resource: "http://app.localhost/mcp",
			scopes_supported: ["foo:read"],
		});
	});

	it("has no suffix for a resource at the root", () => {
		expect(
			mcpAuthMetadataPath({ ...rules, resource: "http://app.localhost/" }),
		).toBe("/.well-known/oauth-protected-resource");
	});

	it("refuses a resource that is not an absolute URL", () => {
		expect(() => mcpAuthMetadataCreate({ ...rules, resource: "/mcp" })).toThrow(
			'mcpAuthMetadataCreate: resource must be an absolute http(s) URL, found "/mcp"',
		);
	});

	it("refuses a resource with a query", () => {
		expect(() =>
			mcpAuthMetadataCreate({
				...rules,
				resource: "http://app.localhost/mcp?a=1",
			}),
		).toThrow("resource must have no query or fragment");
	});

	it("refuses an empty audience", () => {
		expect(() => mcpAuthMetadataCreate({ ...rules, audience: " " })).toThrow(
			"mcpAuthMetadataCreate: audience must not be empty",
		);
	});
});
