import { Console } from "node:console";
import { PassThrough } from "node:stream";

/** A capture of `globalThis.console`: `output()` reads what was printed, `restore()` puts the old console back. */
export type TelemetryConsoleCapture = {
	output: () => string;
	restore: () => void;
};

/** Replaces `globalThis.console` with a real one that writes to a string, so the console exporters can be read. */
export const telemetryConsoleCapture = (): TelemetryConsoleCapture => {
	const sink = new PassThrough();
	let printed = "";
	sink.on("data", (chunk: Buffer) => {
		printed += chunk.toString();
	});
	const consoleOriginal = globalThis.console;
	globalThis.console = new Console(sink);
	return {
		output: () => printed,
		restore: () => {
			globalThis.console = consoleOriginal;
		},
	};
};
