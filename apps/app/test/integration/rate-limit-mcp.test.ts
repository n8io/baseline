import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationMcpRpc } from "./integration-mcp.ts";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

// The MCP's refused-token limit on the production build: one Server on the memory store, no proxy
// trusted, so the socket's address is the client. Its API budget is 2 a minute.
let server: ProductionServer;

beforeAll(async () => {
	server = await productionServerStart({
		databaseUrl: "memory://",
		env: {
			CACHE_URL: "memory://",
			RATE_LIMIT_API_PER_MINUTE: "2",
			RATE_LIMIT_AUTH_PER_MINUTE: "1000",
		},
	});
}, productionServerBootMs);

afterAll(async () => {
	await server?.stop();
});

const message = { id: 1, jsonrpc: "2.0", method: "tools/list" };

describe("the MCP refused-token limit on the production build", () => {
	it("counts a missing and a forged token against the IP, then answers 429 before the token check", async () => {
		const missing = await integrationMcpRpc({ message, url: server.url });
		const forged = await integrationMcpRpc({
			message,
			token: "forged",
			url: server.url,
		});
		const over = await integrationMcpRpc({
			message,
			token: "forged",
			url: server.url,
		});

		expect([missing.status, forged.status, over.status]).toEqual([
			401, 401, 429,
		]);
	});
});
