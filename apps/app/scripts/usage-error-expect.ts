import type { SpawnSyncReturns } from "node:child_process";
import { expect } from "vitest";

/** A script run that refused its input: exit 1, the usage on stderr, and no stack trace. */
export const usageErrorExpect = (run: SpawnSyncReturns<string>): void => {
	expect(run.status).toBe(1);
	expect(run.stderr).toContain("Usage:");
	expect(run.stderr).not.toMatch(/\n\s+at /);
};
