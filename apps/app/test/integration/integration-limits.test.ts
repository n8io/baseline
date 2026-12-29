import { describe, expect, it } from "vitest";
import {
	integrationLimitsBootMs,
	integrationLimitsRead,
} from "./integration-limits.ts";

// Reads and runs no file of the app.

const defaults = { cpus: 8 };

describe("integrationLimitsRead", () => {
	it("defaults to a boot's time for a hook and one worker per CPU", () => {
		expect(integrationLimitsRead({ ...defaults, env: {} })).toEqual({
			hookTimeout: integrationLimitsBootMs,
			maxWorkers: 8,
			testTimeout: 5_000,
		});
	});

	it("starts at most 12 workers by default, which Postgres's 100 connections can serve", () => {
		expect(integrationLimitsRead({ cpus: 64, env: {} }).maxWorkers).toBe(12);
		expect(
			integrationLimitsRead({
				cpus: 64,
				env: { INTEGRATION_MAX_WORKERS: "20" },
			}).maxWorkers,
		).toBe(20);
	});

	it("takes each limit from its variable, so a loaded machine can slow every integration run", () => {
		expect(
			integrationLimitsRead({
				...defaults,
				env: {
					INTEGRATION_HOOK_TIMEOUT_MS: "60000",
					INTEGRATION_MAX_WORKERS: "2",
					INTEGRATION_TEST_TIMEOUT_MS: "30000",
				},
			}),
		).toEqual({ hookTimeout: 60_000, maxWorkers: 2, testTimeout: 30_000 });
	});

	it("ignores a value that is not a positive whole number", () => {
		expect(
			integrationLimitsRead({
				...defaults,
				env: {
					INTEGRATION_HOOK_TIMEOUT_MS: "soon",
					INTEGRATION_MAX_WORKERS: "0",
					INTEGRATION_TEST_TIMEOUT_MS: "-5",
				},
			}),
		).toEqual({
			hookTimeout: integrationLimitsBootMs,
			maxWorkers: 8,
			testTimeout: 5_000,
		});
	});
});
