// Started by register.test.ts with the preload and the OTEL_* variables the test sets: prints how long
// telemetryShutdown took, in milliseconds, then how many timers are still active after it.
import { loggerCreate } from "@n8io/baseline-logger";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { telemetryFixtureGoWait } from "./telemetry-fixture-go-wait.ts";

const logger = loggerCreate();

await telemetryFixtureGoWait();

logger.info("fixture record");
const startedAt = performance.now();
await telemetryShutdown();
console.log(Math.round(performance.now() - startedAt));
console.log(
	`timers: ${process.getActiveResourcesInfo().filter((name) => name === "Timeout").length}`,
);
