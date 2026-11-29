import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { format } from "node:util";
import { afterAll, afterEach, expect } from "vitest";

// A green run prints nothing at error level: a line that looks like a failure in a passing run
// teaches people to ignore real ones. Matches pino's error and fatal levels and `error:` lines (git's).
// Runs in every unit worker, so the unit run itself is the check: no second run of the suite.
// It sees what the worker writes: console, process.stdout and process.stderr, and the descriptors
// pino writes to. A child process that inherits the descriptors is not seen here.
const failureLine = /"level":(50|60)|^error:/m;

const written: string[] = [];
const record = (text: string): void => {
	if (failureLine.test(text)) written.push(text.trim());
};
const textOf = (chunk: unknown): string =>
	typeof chunk === "string"
		? chunk
		: Buffer.from(chunk as Uint8Array).toString();

for (const stream of [process.stdout, process.stderr]) {
	const write = stream.write.bind(stream) as (...args: unknown[]) => boolean;
	stream.write = ((chunk: unknown, ...rest: unknown[]) => {
		record(textOf(chunk));
		return write(chunk, ...rest);
	}) as typeof stream.write;
}
for (const method of ["error", "info", "log", "warn"] as const) {
	const original = console[method].bind(console) as (
		...args: unknown[]
	) => void;
	console[method] = (...args: unknown[]) => {
		record(format(...args));
		original(...args);
	};
}
const writeSync = fs.writeSync.bind(fs) as (...args: unknown[]) => number;
fs.writeSync = ((...args: [number, unknown, ...unknown[]]) => {
	if (args[0] === 1 || args[0] === 2) record(textOf(args[1]));
	return writeSync(...args);
}) as typeof fs.writeSync;
syncBuiltinESMExports();

const quietExpect = (): void => {
	expect(written.splice(0), "error-level lines in a green run").toEqual([]);
};
afterEach(quietExpect);
afterAll(quietExpect);
