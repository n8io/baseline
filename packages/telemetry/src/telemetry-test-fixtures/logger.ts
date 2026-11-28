// Started by register.test.ts with the preload: logs one record through the app's logger,
// then flushes telemetry and exits.
import { loggerCreate } from "@n8io/baseline-logger";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { fixtureGoWait } from "./go.ts";

const logger = loggerCreate();

await fixtureGoWait();

logger.info("fixture record");
await telemetryShutdown();
