// Entry point for migrations: run once per deploy, before the new version starts.
import { loggerCreate } from "@n8io/baseline-logger";
import { postgresMigrate } from "@n8io/baseline-postgres";
import { queueMigrate, queueSchedulesSync } from "@n8io/baseline-queue";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { fooSchedules } from "#contexts/foo/index.ts";
import { ENV } from "#env";
import { connectionsClose } from "./connections.ts";
import { errorTrackingOpen } from "./error-tracking-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

const logger = loggerCreate();

if (ENV.DATABASE_URL === "memory://") {
	logger.info("memory database: nothing to migrate");
	process.exit(0);
}
// What errorTrackingOpen adds to close before this process ends.
let steps: ShutdownSteps = { intakes: [], resources: [] };
// piece-start: error-tracking
steps = errorTrackingOpen({ entryPoint: "migrate", env: ENV, steps });
// piece-end: error-tracking
try {
	// Postgres itself where DATABASE_URL is a connection pooler: postgresMigrate refuses one.
	const databaseUrl = ENV.DATABASE_MIGRATE_URL ?? ENV.DATABASE_URL;
	await postgresMigrate({ databaseUrl, migrationsFolder: "./migrations" });
	// piece-start: queue
	await queueMigrate({ databaseUrl });
	// Schedules are synced here and not at Worker boot: migrate runs once per deploy with the newest
	// code, so a Worker of the previous version that boots mid-rollout cannot undo them.
	await queueSchedulesSync({
		databaseUrl,
		env: ENV,
		schedules: [
			...fooSchedules,
			// wiring: schedules
		],
	});
	// piece-end: queue
} catch (err) {
	logger.fatal({ err }, "Migrate failed");
	throw err;
} finally {
	// Error tracking waits about 2 s at most for the reports in flight.
	await connectionsClose(steps);
	await telemetryShutdown();
}
