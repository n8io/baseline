import { randomUUID } from "node:crypto";

// A new database's name: the run's id, so the run drops its own databases and no other run's.
export const integrationDatabaseNameCreate = (runId: string): string =>
	`test_${runId}_${randomUUID().replaceAll("-", "")}`;
