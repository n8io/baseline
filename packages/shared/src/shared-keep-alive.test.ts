import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { sharedKeepAlive } from "./shared-keep-alive.ts";

describe("sharedKeepAlive", () => {
	it("keeps idle connections for 65 s and gives headers longer", () => {
		const server = createServer();

		sharedKeepAlive(server);

		expect(server.keepAliveTimeout).toBe(65_000);
		expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
	});

	it("gives a request 30 s to arrive, where Node's default is 300 s", () => {
		const server = createServer();

		sharedKeepAlive(server);

		expect(server.requestTimeout).toBe(30_000);
	});

	it("tells the client the timeout", async () => {
		const server = createServer((_request, response) => response.end("ok"));
		sharedKeepAlive(server);
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		const address = server.address();
		const port = typeof address === "object" && address ? address.port : 0;

		const response = await fetch(
			new URL(
				"/",
				Object.assign(new URL("http://127.0.0.1"), { port: String(port) }),
			).href,
		);
		await response.text();
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));

		expect(response.headers.get("keep-alive")).toBe("timeout=65");
	});
});
