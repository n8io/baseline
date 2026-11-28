import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { sharedKeepAlive } from "./shared-keep-alive.ts";

describe("sharedKeepAlive", () => {
	it("keeps idle connections for 65 s and gives headers longer", () => {
		const server = createServer();

		sharedKeepAlive(server);

		expect(server.keepAliveTimeout).toBe(65_000);
		expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
	});

	it("tells the client the timeout", async () => {
		const server = createServer((_request, response) => response.end("ok"));
		sharedKeepAlive(server);
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		const { port } = server.address() as AddressInfo;

		const response = await fetch(`http://127.0.0.1:${port}/`);
		await response.text();
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));

		expect(response.headers.get("keep-alive")).toBe("timeout=65");
	});
});
