import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll } from "vitest";
import { cliTestProcessRun } from "./cli-test-process.ts";

/** A URL nothing listens on, for tests that must not reach a server. */
export const cliTestUrl = "http://127.0.0.1:1";

/**
 * Registers a temp config directory for the calling test file (made before all, removed after all)
 * and returns it with `run`, which runs the fixture CLI as a child process on that directory.
 */
export const cliTestRunCreate = () => {
	let config = "";

	beforeAll(async () => {
		config = await mkdtemp(join(tmpdir(), "cli-test-"));
	});

	afterAll(async () => {
		await rm(config, { force: true, recursive: true });
	});

	return {
		get config() {
			return config;
		},
		// `env` adds to the child's env; `stdin`, when given, is written to it.
		run: (
			args: string[],
			{
				env = {},
				stdin,
			}: { env?: Record<string, string>; stdin?: string } = {},
		) =>
			cliTestProcessRun({
				args,
				config,
				env,
				...(stdin === undefined ? {} : { stdin }),
			}),
	};
};
