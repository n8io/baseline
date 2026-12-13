// Started by register.test.ts with telemetry-test-fixtures/preload.ts. Sends one Redis command
// outside any span and one inside a span to a stand-in server, then flushes telemetry and exits.

import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { telemetrySpanRun } from "@n8io/baseline-telemetry/span";
import { createClient } from "redis";
import { telemetryFixtureGoWait } from "./telemetry-fixture-go-wait.ts";
import { telemetryRedisServerCreate } from "./telemetry-redis-server.ts";
import { telemetryServerPort } from "./telemetry-server-port.ts";

await telemetryFixtureGoWait();

const server = telemetryRedisServerCreate();

server.listen(0, "127.0.0.1", async () => {
	const port = telemetryServerPort(server);
	const client = createClient({
		url: Object.assign(new URL("redis://127.0.0.1"), { port: String(port) })
			.href,
	});
	await client.connect();
	await client.get("outside");
	await telemetrySpanRun("inside", () => client.get("inside"));
	client.destroy();
	server.close();
	await telemetryShutdown();
});
