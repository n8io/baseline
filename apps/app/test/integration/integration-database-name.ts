import { randomInt } from "node:crypto";

// Letters from g to z: no digit and no hex digit, so a span carrying the name never reads as an
// id or a number to the telemetry naming check.
const alphabet = "ghijklmnopqrstuvwxyz";

const lettersCreate = (length: number): string =>
	Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");

// A run's id, which its databases are named from so the run drops its own and no other run's.
export const integrationDatabaseNameRunIdCreate = (): string =>
	lettersCreate(8);

// A new database's name: the run's id, then a random part.
export const integrationDatabaseNameCreate = (runId: string): string =>
	`test_${runId}_${lettersCreate(16)}`;
