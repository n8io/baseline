// Started by register.test.ts with telemetry-test-fixtures/preload.ts. Serves one
// request with a query, one health probe, then flushes telemetry and exits.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { telemetryFixtureGoWait } from "./telemetry-fixture-go-wait.ts";

await telemetryFixtureGoWait();

const server = createServer((_request, response) => {
	response.end("ok");
});

server.listen(0, "127.0.0.1", async () => {
	const { port } = server.address() as AddressInfo;
	const origin = Object.assign(new URL("http://127.0.0.1"), {
		port: String(port),
	});
	await (await fetch(new URL("/foos?name=canary", origin))).text();
	await (await fetch(new URL("/livez", origin))).text();
	server.close();
	await telemetryShutdown();
});
