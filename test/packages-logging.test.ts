import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "packages");

const sourcesList = (directory: string): string[] =>
	readdirSync(directory).flatMap((name) => {
		const path = join(directory, name);
		if (statSync(path).isDirectory()) {
			return name === "node_modules" || name === "dist"
				? []
				: sourcesList(path);
		}
		return path.endsWith(".ts") &&
			!/\.(test|contract)\.ts$/.test(path) &&
			!path.includes("-test-fixtures")
			? [path]
			: [];
	});

type Call = {
	file: string;
	level: string;
	message: string | undefined;
	text: string;
};

const stringsStrip = (text: string): string =>
	text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');

// The call's text up to its closing paren, with string literals blanked so a message never counts as code.
const callEnd = (source: string, from: number): number => {
	let depth = 1;
	for (let at = from; at < source.length; at += 1) {
		const char = source[at];
		if (char === '"' || char === "'" || char === "`") {
			const close = source.indexOf(char, at + 1);
			at = close === -1 ? source.length : close;
		} else if (char === "(") depth += 1;
		else if (char === ")" && --depth === 0) return at;
	}
	return source.length;
};

const lastLiteral = (call: string): string | undefined =>
	call.match(/"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g)?.at(-1);

const calls: Call[] = readdirSync(root)
	.filter((name) =>
		statSync(join(root, name, "src"), { throwIfNoEntry: false })?.isDirectory(),
	)
	.flatMap((name) => sourcesList(join(root, name, "src")))
	.flatMap((path) => {
		const source = readFileSync(path, "utf8");
		const file = path.slice(root.length + 1);
		return [
			...source.matchAll(
				/\b(?:logger\(\)|logger|log|out)\??\.(info|debug|warn|error)\(/g,
			),
		].map((match) => ({
			file,
			level: match[1] ?? "",
			message: lastLiteral(
				source.slice(
					match.index + match[0].length,
					callEnd(source, match.index + match[0].length),
				),
			),
			text: stringsStrip(
				source.slice(
					match.index + match[0].length,
					callEnd(source, match.index + match[0].length),
				),
			),
		}));
	});

const callsList = (): Call[] => calls;

// Info and debug are for events a person reads while troubleshooting a boot or a stop, never for a request path. Add a line here only with a reason.
const quietAllowed = new Set([
	"analytics/src/analytics-logger.ts:debug", // the no-vendor stand-in logs each event
	"feature-flags-server/src/feature-flags-server-log.ts:info", // flag service answers again
	"postgres/src/postgres-pool.ts:info", // boot line
	"queue/src/queue.ts:info", // boot line
	"redis/src/redis-client.ts:info", // boot line
	"shutdown/src/shutdown-handle.ts:info", // stop start and finish
]);

it("logs at info or debug only where a boot or a stop needs a line", () => {
	const found = new Set(
		callsList()
			.filter((call) => call.level === "info" || call.level === "debug")
			.map((call) => `${call.file}:${call.level}`),
	);
	expect([...found].filter((key) => !quietAllowed.has(key))).toEqual([]);
	expect([...quietAllowed].filter((key) => !found.has(key))).toEqual([]);
});

it("passes the error to every error log, so a failure shows its cause", () => {
	const bare = callsList().filter(
		(call) =>
			call.level === "error" &&
			!/\berr\b|\berror\b/.test(call.text) &&
			!call.file.startsWith("shutdown/"),
	);
	expect(bare.map((call) => call.file)).toEqual([]);
});

it("opens each connecting Package with one info line, so a boot shows what it opened", () => {
	const files = [
		"postgres/src/postgres-pool.ts",
		"queue/src/queue.ts",
		"redis/src/redis-client.ts",
	];
	for (const file of files) {
		const infos = callsList().filter(
			(call) => call.file === file && call.level === "info",
		);
		expect(infos).toHaveLength(1);
	}
});

it("never puts a connection URL in a log", () => {
	const leaks = callsList().filter((call) =>
		/url|connectionstring|\bdsn\b/i.test(call.text),
	);
	expect(leaks.map((call) => call.file)).toEqual([]);
});

it("words every warn and error as what happened, a semicolon, then what the system does next, so no log lacks a clear reason", () => {
	const unclear = callsList().filter(
		(call) =>
			(call.level === "warn" || call.level === "error") &&
			call.message !== undefined &&
			!call.message.includes("; "),
	);
	expect(unclear.map((call) => `${call.file}: ${call.message}`)).toEqual([]);
});
