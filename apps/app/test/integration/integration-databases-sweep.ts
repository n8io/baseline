import { setTimeout as delay } from "node:timers/promises";
import { integrationDatabasesDropReleased } from "./integration-databases-drop.ts";

// A copy of a large Project's template is about 12 MB, and CI keeps Postgres's data in memory, so a run
// of several hundred tests fills it unless finished databases go as it runs (about 600 MB wait here).
const atLeast = 50;
const everyMs = 1000;

/** Drops the databases tests have released, in batches, until `stop`. */
export const integrationDatabasesSweepStart = (run: {
	databaseUrl: string;
	runId: string;
}): { stop: () => Promise<void> } => {
	const stopping = new AbortController();
	const sweep = async (): Promise<void> => {
		while (!stopping.signal.aborted) {
			try {
				await delay(everyMs, undefined, { signal: stopping.signal });
				await integrationDatabasesDropReleased({ ...run, atLeast });
			} catch (error) {
				// The run's end drops what is left, so a failed sweep fails no test.
				if (!stopping.signal.aborted) {
					console.warn(
						`Finished test databases were not dropped; trying again: ${(error as Error).message}`,
					);
				}
			}
		}
	};
	const swept = sweep();
	return {
		stop: async () => {
			stopping.abort();
			await swept;
		},
	};
};
