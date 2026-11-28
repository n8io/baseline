import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll } from "vitest";
import { cliCreate } from "./cli.ts";
import { cliTestDocument, cliTestOperations } from "./cli-test-app.ts";
import {
	type CliTestProcessRunResult,
	cliTestProcessRun,
} from "./cli-test-process.ts";

/** A URL nothing listens on, for tests that must not reach a server. */
export const cliTestUrl = "http://127.0.0.1:1";

/** What `run` takes beside the arguments: env to add to the child's, and text for its stdin. */
type CliTestRunOptions = {
	env?: Record<string, string>;
	stdin?: string;
};

/** What `cliTestRunCreate` returns. */
export type CliTestRun = {
	readonly config: string;
	run: (
		args: readonly string[],
		options?: CliTestRunOptions,
	) => Promise<CliTestProcessRunResult>;
};

// The env the fixture CLI reads. A run sees only the ones it is given, as a child process with
// only PATH and its own env would.
const envRead = (name: string): boolean =>
	name.startsWith("ACME_APP_") ||
	name === "CLI_TEST_SERVERS" ||
	name === "XDG_CONFIG_HOME";

// One run at a time: a run swaps process.env, stdout, stderr and the exit code.
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs the fixture CLI (cli-test-app.ts) in this process, as its main would run it: `env` is the
 * only CLI env it sees, `CLI_TEST_SERVERS` replaces the environments, and what it writes and the
 * exit code it sets are read back. A child process per command took about 1 s on a busy CI runner,
 * and a test that sends four commands went past the 5 s limit.
 */
const cliTestInProcessRun = ({
	args,
	env,
}: {
	args: readonly string[];
	env: Record<string, string>;
}): Promise<CliTestProcessRunResult> => {
	const run = queue.then(async () => {
		const before = Object.entries(process.env).filter(([name]) =>
			envRead(name),
		);
		const out: string[] = [];
		const err: string[] = [];
		const { write: outWrite } = process.stdout;
		const { write: errWrite } = process.stderr;
		const codeBefore = process.exitCode;
		for (const [name] of before) delete process.env[name];
		Object.assign(process.env, env);
		process.exitCode = undefined;
		process.stdout.write = ((chunk: string) => {
			out.push(String(chunk));
			return true;
		}) as typeof process.stdout.write;
		process.stderr.write = ((chunk: string) => {
			err.push(String(chunk));
			return true;
		}) as typeof process.stderr.write;
		try {
			const servers = env["CLI_TEST_SERVERS"];
			await cliCreate({
				document:
					servers === undefined
						? cliTestDocument
						: { ...cliTestDocument, servers: JSON.parse(servers) },
				name: "acme-app",
				operations: cliTestOperations,
			}).run(args);
			return {
				code: Number(process.exitCode ?? 0),
				stderr: err.join(""),
				stdout: out.join(""),
			};
		} finally {
			process.stdout.write = outWrite;
			process.stderr.write = errWrite;
			process.exitCode = codeBefore;
			for (const name of Object.keys(process.env).filter(envRead)) {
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
 * and returns it with `run`, which runs the fixture CLI on that directory: in this process, or as a
 * child process when the run has `stdin`, since only a process of its own has a stdin to read.
 */
export const cliTestRunCreate = (): CliTestRun => {
	let config = "";

	beforeAll(async () => {
		config = await mkdtemp(join(tmpdir(), "cli-test-"));
	});

	afterAll(async () => {
		await rm(config, { force: true, recursive: true });
	});

	return {
		get config(): string {
			return config;
		},
		// `env` adds to the CLI env the run sees; `stdin`, when given, is written to the child's.
		run: (
			args: readonly string[],
			{ env = {}, stdin }: CliTestRunOptions = {},
		): Promise<CliTestProcessRunResult> =>
			stdin === undefined
				? cliTestInProcessRun({
						args,
						env: { XDG_CONFIG_HOME: config, ...env },
					})
				: cliTestProcessRun({ args, config, env, stdin }),
	};
};
