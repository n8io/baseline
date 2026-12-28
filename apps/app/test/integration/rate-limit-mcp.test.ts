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
	it("counts forged and missing tokens against the IP, then answers 429 before the token check", async () => {
		const statuses: number[] = [];
		for (const token of ["forged", "forged"]) {
			const res = await integrationMcpRpc({ message, token, url: server.url });
			statuses.push(res.status);
		}
		const missing = await integrationMcpRpc({ message, url: server.url });
		statuses.push(missing.status);

		expect(statuses).toEqual([401, 401, 429]);
	});
});
