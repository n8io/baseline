// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The rules a Package's log calls follow, read from source: the log call sites in, the problems out.
// A Package logs only where a person can act on the line, and the message says why.
type Call = {
	file: string;
	level: string;
	message: string | undefined;
	text: string;
};

export type PackagesLoggingSource = { file: string; source: string };

// Info and debug are for a boot or a stop, never a request path. Add a line here only with a reason.
const quietAllowed = new Set([
	"analytics/src/analytics-logger.ts:debug", // the no-vendor stand-in logs each event
	"feature-flags-server/src/feature-flags-server-log.ts:info", // flag service answers again
	"postgres/src/postgres-pool.ts:info", // boot line
	"queue/src/queue.ts:info", // boot line
	"redis/src/redis-client.ts:info", // boot line
	"shutdown/src/shutdown-handle.ts:info", // stop start and finish
]);

const bootFiles = [
	"postgres/src/postgres-pool.ts",
	"queue/src/queue.ts",
	"redis/src/redis-client.ts",
];

const stringsStrip = (text: string): string =>
	text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');

const lastLiteral = (call: string): string | undefined =>
	call.match(/"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g)?.at(-1);

// Where the call's closing paren is, skipping string literals so a message never counts as code.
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

const callsRead = ({ file, source }: PackagesLoggingSource): Call[] =>
	[
		...source.matchAll(
			/\b(?:logger\(\)|logger|log|out)\??\.(info|debug|warn|error)\(/g,
		),
	].map((match) => {
		const inside = source.slice(
			match.index + match[0].length,
			callEnd(source, match.index + match[0].length),
		);
		return {
			file,
			level: match[1] ?? "",
			message: lastLiteral(inside),
			text: stringsStrip(inside),
		};
	});

export const packagesLoggingProblems = (
	sources: readonly PackagesLoggingSource[],
): string[] => {
	const calls = sources.flatMap(callsRead);
	const quiet = new Set(
		calls
			.filter((call) => call.level === "info" || call.level === "debug")
			.map((call) => `${call.file}:${call.level}`),
	);
	return [
		...[...quiet]
			.filter((key) => !quietAllowed.has(key))
			.map(
				(key) =>
					`${key} logs at info or debug outside a boot or a stop: log it at warn or error with a reason, or drop it`,
			),
		...[...quietAllowed]
			.filter((key) => !quiet.has(key))
			.map(
				(key) =>
					`${key} is allowed but no longer logs: remove it from the allowlist`,
			),
		...calls
			.filter(
				(call) =>
					call.level === "error" &&
					!/\berr\b|\berror\b/.test(call.text) &&
					!call.file.startsWith("shutdown/"),
			)
			.map(
				(call) => `${call.file} has an error log with no err: pass the error`,
			),
		...bootFiles
			.filter(
				(file) =>
					sources.some((s) => s.file === file) &&
					calls.filter((c) => c.file === file && c.level === "info").length !==
						1,
			)
			.map((file) => `${file} must log exactly one info boot line`),
		...calls
			.filter((call) => /url|connectionstring|\bdsn\b/i.test(call.text))
			.map((call) => `${call.file} names a URL or DSN in a log: never log one`),
		...calls
			.filter(
				(call) =>
					(call.level === "warn" || call.level === "error") &&
					call.message !== undefined &&
					!call.message.includes("; "),
			)
			.map(
				(call) =>
					`${call.file}: ${call.message} must read "what happened; what the system does next"`,
			),
	];
};
