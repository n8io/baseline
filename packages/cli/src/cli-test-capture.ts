import type { CliTestRunResult } from "./cli-test-run.ts";

// `process.stdout.write` is overloaded, so it is set by name.
const writeSet = (stream: NodeJS.WriteStream, write: unknown): void => {
	Reflect.set(stream, "write", write);
};

/**
 * Runs `run` with stdout, stderr and the exit code captured: what it writes and the exit code it
 * sets are read back, and all three are put back as they were.
 */
export const cliTestCapture = async (
	run: () => Promise<void>,
): Promise<CliTestRunResult> => {
	const out: string[] = [];
	const err: string[] = [];
	const { write: outWrite } = process.stdout;
	const { write: errWrite } = process.stderr;
	const codeBefore = process.exitCode;
	process.exitCode = undefined;
	writeSet(process.stdout, (chunk: string) => {
		out.push(String(chunk));
		return true;
	});
	writeSet(process.stderr, (chunk: string) => {
		err.push(String(chunk));
		return true;
	});
	try {
		await run();
		return {
			code: Number(process.exitCode ?? 0),
			stderr: err.join(""),
			stdout: out.join(""),
		};
	} finally {
		writeSet(process.stdout, outWrite);
		writeSet(process.stderr, errWrite);
		process.exitCode = codeBefore;
	}
};
