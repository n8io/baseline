import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll } from "vitest";
import { cliTestCreate } from "./cli-test-app.ts";
import { cliTestCapture } from "./cli-test-capture.ts";

/** A URL nothing listens on, for tests that must not reach a server. */
export const cliTestUrl = "http://127.0.0.1:1";

/** What a fixture CLI run printed and exited with. */
export type CliTestRunResult = {
	code: number;
	stderr: string;
	stdout: string;
};

/** What `cliTestRunCreate` returns. */
export type CliTestRun = {
	readonly config: string;
	run: (
		args: readonly string[],
		options?: { env?: Record<string, string> },
	) => Promise<CliTestRunResult>;
};

/** The env the fixture CLI reads. A run sees only the ones it is given, as a child process would. */
export const cliTestEnvIsRead = (name: string): boolean =>
	name.startsWith("ACME_APP_") ||
	name === "CLI_TEST_SERVERS" ||
	name === "XDG_CONFIG_HOME";

// One run at a time: a run swaps process.env, stdout, stderr and the exit code.
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs the fixture CLI (cli-test-app.ts) in this process, as its main would run it: `env` is the
 * only CLI env it sees, and what it writes and the exit code it sets are read back. A child process
 * per command took about 1 s on a busy CI runner, and a test that sends four commands went past the
 * 5 s limit.
 */
export const cliTestInProcessRun = (
	args: readonly string[],
	env: Record<string, string>,
): Promise<CliTestRunResult> => {
	const run = queue.then(async () => {
		const before = Object.entries(process.env).filter(([name]) =>
			cliTestEnvIsRead(name),
		);
		const commandRun = () => cliTestCreate(env["CLI_TEST_SERVERS"]).run(args);
		for (const [name] of before) delete process.env[name];
		Object.assign(process.env, env);
		try {
			return await cliTestCapture(commandRun);
		} finally {
			for (const name of Object.keys(process.env).filter(cliTestEnvIsRead)) {
				delete process.env[name];
			}
			for (const [name, value] of before) process.env[name] = value;
		}
	});
	queue = run.catch(() => undefined);
	return run;
};

/**
 * Registers a temp config directory for the calling test file (made before all, removed after all)
 * and returns it with `run`, which runs the fixture CLI in this process on that directory.
 */
export const cliTestRunCreate = (): CliTestRun => {
	let config = "";

	beforeAll(async () => {
		config = await mkdtemp(join(tmpdir(), "cli-test-"));
	});

	afterAll(async () => {
		await rm(config, { recursive: true });
	});

	return {
		get config(): string {
			return config;
		},
		// `env` adds to the CLI env the run sees.
		run: (args, { env = {} } = {}) =>
			cliTestInProcessRun(args, { XDG_CONFIG_HOME: config, ...env }),
	};
};
