/** What a CLI run printed and exited with. */
export type CliTestOutputCaptureResult = {
	code: number;
	stderr: string;
	stdout: string;
};

/**
 * Runs `run` with this process's stdout, stderr and exit code swapped out, and returns what it
 * wrote and the exit code it set. The three are put back when it ends.
 */
export const cliTestOutputCapture = async (
	run: () => Promise<unknown>,
): Promise<CliTestOutputCaptureResult> => {
	const out: string[] = [];
	const err: string[] = [];
	const { write: outWrite } = process.stdout;
	const { write: errWrite } = process.stderr;
	const codeBefore = process.exitCode;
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
		await run();
		return {
			code: Number(process.exitCode ?? 0),
			stderr: err.join(""),
			stdout: out.join(""),
		};
	} finally {
		process.stdout.write = outWrite;
		process.stderr.write = errWrite;
		process.exitCode = codeBefore;
	}
};
