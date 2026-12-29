import { randomBytes } from "node:crypto";
import { type Actor, authnCreate } from "@n8io/baseline-authn";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { httpRouterCreate } from "@n8io/baseline-http";
import type { MiddlewareHandler } from "hono";
import { describe, expect, it } from "vitest";
import {
	mcpOpenAuthnOptionsCreate,
	mcpOpenPath,
	mcpOpenRoutesCreate,
	mcpOpenRulesCreate,
	mcpOpenScopesCreate,
} from "./mcp-open.ts";
import { rateLimitRefusedCreate } from "./rate-limit-refused.ts";

const secret = randomBytes(32).toString("base64url");
const env = { APP_URL: "http://app.localhost", AUTHN_ISSUER_URL: "memory://" };
const rules = mcpOpenRulesCreate({ env, scopes: ["thing:read"] });
const reader: Actor = { id: "u1", kind: "user", scopes: ["thing:read"] };

const authnFor = (
	audience: string,
	actorLookup: Parameters<typeof authnCreate>[0]["actorLookup"] = null,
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
		origin: env.APP_URL,
		secret,
	});

// A context's router: it answers with the Actor it finds, as a Use case would read it.
const things = httpRouterCreate();
things.get("/:thingId", (c) =>
	c.json({ actor: c.get("actor"), thingId: c.req.param("thingId") }),
);
const document = {
	paths: {
		"/api/v1/things/{thingId}": {
			get: { operationId: "thingGet", summary: "Get a thing" },
			post: { operationId: "thingReset", summary: "Reset a thing" },
		},
	},
};

const about = {
	description: "Things and their resets.",
	instructions: "Get a thing before you reset it.",
	title: "Things",
};

const setup = async ({
	actorLookup,
	aboutGiven,
	refusedRateLimit,
	writes,
}: {
	actorLookup?: Parameters<typeof authnCreate>[0]["actorLookup"];
	aboutGiven?: boolean;
	refusedRateLimit?: MiddlewareHandler;
	writes?: string[];
} = {}) => {
	const authn = await authnFor(rules.audience, actorLookup ?? null);
	const other = await authnFor("http://app.localhost/api");
	let documentReads = 0;
	const app = mcpOpenRoutesCreate({
		about: aboutGiven === true ? about : null,
		authn,
		documentGet: async () => {
			documentReads += 1;
			return document;
		},
		mounts: [{ path: "/api/v1/things", router: things }],
		name: "app",
		origin: env.APP_URL,
		refusedRateLimit: refusedRateLimit ?? null,
		rules,
		version: "1.0.0",
		writes: writes ?? null,
	});
	const rpc = async ({
		headers,
		message,
		token,
	}: {
		headers?: Record<string, string>;
		message: unknown;
		token?: string;
	}) =>
		app.request(mcpOpenPath, {
			body: JSON.stringify(message),
			headers: {
				"content-type": "application/json",
				...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
				...headers,
			},
			method: "POST",
		});
	return {
		app,
		documentReads: () => documentReads,
		mcpToken: () => authnTestTokenCreate({ actor: reader, authn }),
		otherToken: () => authnTestTokenCreate({ actor: reader, authn: other }),
		rpc,
	};
};

const toolNames = async (res: Response): Promise<string[]> => {
	const { result } = (await res.json()) as {
		result: { tools: { name: string }[] };
	};
	return result.tools.map((tool) => tool.name);
};

const call = (name: string, args: unknown) => ({
	id: 1,
	jsonrpc: "2.0",
	method: "tools/call",
	params: { arguments: args, name },
});

describe("mcpOpenRoutesCreate refused tokens", () => {
	it("answers 429 before the token is checked when the refused limit is spent", async () => {
		const { rpc } = await setup({
			refusedRateLimit: async (c) => c.json({ code: "RateLimited" }, 429),
		});
		const res = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
			token: "forged",
		});
		expect(res.status).toBe(429);
	});
});

describe("mcpOpenRoutesCreate refused actor", () => {
	it("counts a 403 for a person the app's lookup turned away, then blocks that IP", async () => {
		const refusedRateLimit = rateLimitRefusedCreate({
			keyGenerator: () => "ip:test",
			limit: 1,
			maxBlocked: 10,
			onLimited: (c) => c.json({ code: "RateLimited" }, 429),
			windowMs: 60_000,
		});
		const { mcpToken, rpc } = await setup({
			actorLookup: async () => ({ refused: "no-account" }),
			refusedRateLimit,
		});
		const message = { id: 1, jsonrpc: "2.0", method: "tools/list" };
		const token = await mcpToken();

		const first = await rpc({ message, token });
		const second = await rpc({ message, token });

		expect([first.status, second.status]).toEqual([403, 429]);
	});
});

describe("mcpOpenRulesCreate", () => {
	it("refuses an APP_URL with a path", () => {
		expect(() =>
			mcpOpenRulesCreate({
				env: {
					APP_URL: "https://x.example/base",
					AUTHN_ISSUER_URL: "memory://",
				},
				scopes: [],
			}),
		).toThrow("origin with no path");
	});

	it("makes the endpoint's own URL its audience and resource, built with the URL API", () => {
		expect(rules).toEqual({
			audience: "http://app.localhost/mcp",
			authorizationServers: ["http://app.localhost"],
			resource: "http://app.localhost/mcp",
			scopes: ["thing:read"],
		});
		expect(
			mcpOpenRulesCreate({
				env: {
					APP_URL: "https://app.example",
					AUTHN_ISSUER_URL: "https://issuer.example",
				},
				scopes: [],
			}).authorizationServers,
		).toEqual(["https://issuer.example"]);
	});
});

describe("mcpOpenScopesCreate", () => {
	const scopes = ["thing:update", "thing:delete"];

	it("advertises no scopes while no write is exposed, since the reads need none", () => {
		expect(
			mcpOpenScopesCreate({ scopes, mcpScopes: ["thing:update"], writes: [] }),
		).toEqual([]);
	});

	it("advertises only the scopes the Project names, as an issuer refuses a sign-in that asks for one it does not define", () => {
		expect(
			mcpOpenScopesCreate({
				scopes,
				mcpScopes: ["thing:update"],
				writes: ["thingUpdate"],
			}),
		).toEqual(["thing:update"]);
		expect(
			mcpOpenScopesCreate({ scopes, mcpScopes: [], writes: ["thingUpdate"] }),
		).toEqual([]);
	});

	it("refuses a scope the API does not define", () => {
		expect(() =>
			mcpOpenScopesCreate({ scopes, mcpScopes: ["thing:updat"], writes: [] }),
		).toThrow('"thing:updat"');
	});
});

describe("mcpOpenAuthnOptionsCreate", () => {
	it("checks the MCP's own audience in the token's aud claim, whatever claim the API checks", () => {
		const options = mcpOpenAuthnOptionsCreate({
			provider: { audience: "api", audienceClaim: "client_id", issuerUrl: "x" },
			rules,
		});

		expect(options).toEqual({
			audience: "http://app.localhost/mcp",
			audienceClaim: "aud",
			issuerUrl: "x",
		});
	});
});

describe("mcpOpenRoutesCreate", () => {
	it("serves the protected-resource metadata at its well-known path without a token", async () => {
		const { app } = await setup();
		const res = await app.request("/.well-known/oauth-protected-resource/mcp");

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			authorization_servers: ["http://app.localhost"],
			bearer_methods_supported: ["header"],
			resource: "http://app.localhost/mcp",
			scopes_supported: ["thing:read"],
		});
	});

	it("serves the same metadata at the root well-known path, where a client that skips the path suffix looks", async () => {
		const { app } = await setup();
		const [suffixed, root] = await Promise.all([
			app.request("/.well-known/oauth-protected-resource/mcp"),
			app.request("/.well-known/oauth-protected-resource"),
		]);

		expect(root.status).toBe(200);
		expect(await root.json()).toEqual(await suffixed.json());
	});

	it("tells a client the server's title, description and instructions when a Project gives them", async () => {
		const { app, mcpToken, rpc } = await setup({ aboutGiven: true });
		const init = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "initialize" },
			token: await mcpToken(),
		});
		const metadata = await app.request(
			"/.well-known/oauth-protected-resource/mcp",
		);

		expect(await init.json()).toMatchObject({
			result: {
				instructions: about.instructions,
				serverInfo: {
					description: about.description,
					name: "app",
					title: about.title,
				},
			},
		});
		expect(await metadata.json()).toMatchObject({ resource_name: about.title });
	});

	it("walks the handshake Claude makes for a custom integration: challenge, metadata, initialize, initialized, list, call", async () => {
		const { app, mcpToken, rpc } = await setup();
		const challenge = await rpc({
			message: { id: 0, jsonrpc: "2.0", method: "initialize" },
		});
		const header = challenge.headers.get("www-authenticate") ?? "";
		const metadataUrl = new URL(
			/resource_metadata="([^"]+)"/.exec(header)?.[1] ?? "",
		);
		const metadata = await app.request(metadataUrl.pathname);
		const token = await mcpToken();
		const headers = {
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2025-06-18",
		};
		const init = await rpc({
			headers,
			message: {
				id: 1,
				jsonrpc: "2.0",
				method: "initialize",
				params: {
					capabilities: {},
					clientInfo: { name: "claude-ai", version: "0.1.0" },
					protocolVersion: "2025-06-18",
				},
			},
			token,
		});
		const initialized = await rpc({
			headers,
			message: { jsonrpc: "2.0", method: "notifications/initialized" },
			token,
		});
		const list = await rpc({
			headers,
			message: { id: 2, jsonrpc: "2.0", method: "tools/list" },
			token,
		});

		expect(challenge.status).toBe(401);
		expect(metadata.status).toBe(200);
		expect(init.status).toBe(200);
		expect(initialized.status).toBe(202);
		expect(await toolNames(list)).toEqual(["thingGet"]);
	});

	it("answers the endpoint with a trailing slash too, the form a URL pasted into Claude may take", async () => {
		const { app, mcpToken } = await setup();
		const res = await app.request(`${mcpOpenPath}/`, {
			body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/list" }),
			headers: {
				authorization: `Bearer ${await mcpToken()}`,
				"content-type": "application/json",
			},
			method: "POST",
		});

		expect(res.status).toBe(200);
	});

	it("challenges a request with no token or with a token for the API's audience, and never reads the document", async () => {
		const { documentReads, otherToken, rpc } = await setup();
		const none = await rpc({ message: call("thingGet", {}) });
		const wrong = await rpc({
			message: call("thingGet", {}),
			token: await otherToken(),
		});

		expect(none.status).toBe(401);
		expect(none.headers.get("www-authenticate")).toBe(
			'Bearer resource_metadata="http://app.localhost/.well-known/oauth-protected-resource/mcp"',
		);
		expect(wrong.status).toBe(401);
		expect(documentReads()).toBe(0);
	});

	it("refuses a request from another origin before it checks the token", async () => {
		const { mcpToken, rpc } = await setup();
		const res = await rpc({
			headers: { origin: "https://evil.example" },
			message: { id: 1, jsonrpc: "2.0", method: "ping" },
			token: await mcpToken(),
		});

		expect(res.status).toBe(403);
		const own = await rpc({
			headers: { origin: "http://app.localhost" },
			message: { id: 1, jsonrpc: "2.0", method: "ping" },
			token: await mcpToken(),
		});
		expect(own.status).toBe(200);
	});

	it("answers a GET or DELETE with 405 and an unsupported protocol version with 400", async () => {
		const { app, mcpToken, rpc } = await setup();
		const authorization = `Bearer ${await mcpToken()}`;
		const get = await app.request(mcpOpenPath, { headers: { authorization } });
		const bad = await rpc({
			headers: { "mcp-protocol-version": "1999-01-01" },
			message: { id: 1, jsonrpc: "2.0", method: "ping" },
			token: await mcpToken(),
		});

		expect(get.status).toBe(405);
		expect(get.headers.get("allow")).toBe("POST");
		expect(bad.status).toBe(400);
	});

	it("lists only the reads by default and reads the document once", async () => {
		const { documentReads, mcpToken, rpc } = await setup();
		const token = await mcpToken();
		const res = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
			token,
		});
		await rpc({
			message: { id: 2, jsonrpc: "2.0", method: "tools/list" },
			token,
		});
		const names = await toolNames(res);

		expect(names).toEqual(["thingGet"]);
		expect(documentReads()).toBe(1);
	});

	it("exposes a write only when it is listed", async () => {
		const { mcpToken, rpc } = await setup({ writes: ["thingReset"] });
		const res = await rpc({
			message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
			token: await mcpToken(),
		});
		const names = await toolNames(res);

		expect(names).toEqual(["thingGet", "thingReset"]);
	});

	// What `thingGet` answers for f1 through the MCP: whether it failed, and the Actor it ran as.
	const thingGetAs = async (options: { writes?: string[] }) => {
		const { mcpToken, rpc } = await setup(options);
		const res = await rpc({
			message: call("thingGet", { thingId: "f1" }),
			token: await mcpToken(),
		});
		const { result } = (await res.json()) as {
			result: { content: { text: string }[]; isError: boolean };
		};
		return {
			isError: result.isError,
			seen: JSON.parse(result.content[0]?.text ?? "") as unknown,
		};
	};

	it("runs a tool in process as the Actor the token names, without the token, once a write is exposed", async () => {
		const { isError, seen } = await thingGetAs({ writes: ["thingReset"] });

		expect(isError).toBe(false);
		expect(seen).toEqual({ actor: reader, thingId: "f1" });
	});

	it.each([{}, { writes: [] }])(
		"runs a tool of an MCP that exposes no write as an Actor with no scopes, keeping its id: %o",
		async (options) => {
			const { seen } = await thingGetAs(options);

			expect(seen).toEqual({
				actor: { ...reader, scopes: [] },
				thingId: "f1",
			});
		},
	);

	it("answers a notification with 202 and a body that is not JSON with 400", async () => {
		const { app, mcpToken, rpc } = await setup();
		const note = await rpc({
			message: { jsonrpc: "2.0", method: "notifications/initialized" },
			token: await mcpToken(),
		});
		const garbled = await app.request(mcpOpenPath, {
			body: "{",
			headers: { authorization: `Bearer ${await mcpToken()}` },
			method: "POST",
		});

		expect(note.status).toBe(202);
		expect(garbled.status).toBe(400);
	});
});
