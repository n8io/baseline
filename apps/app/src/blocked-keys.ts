// Entry point for an operator: lists and releases the Event keys a failed Event holds back.
// Run it in a pod as the migrate entry runs, `node src/blocked-keys.ts` (locally `pnpm blocked-keys`):
//   (no arguments)             lists every blocked key
//   retry <consumer> <key>     runs the failed Event again, before the Events waiting behind it
//   give-up <consumer> <key>   deletes the failed Event, so the key moves on (its dead-letter copy stays)
// <consumer> is the Event handler's queueName. It exits 1 when it released nothing.
// `pnpm piece-remove queue` deletes this file.
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { ENV } from "#env";
import { blockedKeysRun } from "./blocked-keys-run.ts";
import { connectionsClose } from "./connections.ts";
import { databaseOpen } from "./database-open.ts";
import { queueOpen } from "./queue-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

const { database, poolMax } = databaseOpen({
	poolMax: 2,
	role: "publisher",
	url: ENV.DATABASE_URL,
});
// What queueOpen adds to close, then the pool, in that order.
const poolSteps: ShutdownSteps = {
	intakes: [],
	resources:
		database === "memory"
			? []
			: [{ close: () => database.end(), name: "database" }],
};
let closing = poolSteps;
try {
	const { queue, steps } = await queueOpen({
		database,
		poolMax,
		role: "publisher",
		steps: poolSteps,
	});
	closing = steps;
	if (queue === "memory") {
		console.error("DATABASE_URL is memory://: there is no queue to look at");
		process.exitCode = 1;
	} else {
		process.exitCode = await blockedKeysRun(queue, process.argv.slice(2));
	}
} finally {
	await connectionsClose(closing);
	// Its spans and logs are lost when the process ends unflushed.
	await telemetryShutdown();
}
