import { Console } from "node:console";
import { PassThrough } from "node:stream";

/** What a script printed and the exit code it set while it read its command line. */
export type ArgsReadCaptured<T> = {
	parsed: T;
	status: number;
	stderr: string;
	stdout: string;
};

/**
 * Runs a script's args reader in this process, as its main does first, with the console written to
 * strings and the exit code it sets read back and cleared. A test reads what a run of the script
 * would print and exit with, without booting a Node process for it.
 */
export const argsReadCapture = <T>(read: () => T): ArgsReadCaptured<T> => {
	let stdout = "";
	let stderr = "";
	const out = new PassThrough().on("data", (chunk: Buffer) => {
		stdout += chunk.toString();
	});
	const err = new PassThrough().on("data", (chunk: Buffer) => {
		stderr += chunk.toString();
	});
	const consoleOriginal = globalThis.console;
	const exitCodeOriginal = process.exitCode;
	globalThis.console = new Console(out, err);
	try {
		const parsed = read();
		return { parsed, status: Number(process.exitCode ?? 0), stderr, stdout };
	} finally {
		globalThis.console = consoleOriginal;
		process.exitCode = exitCodeOriginal;
	}
};
