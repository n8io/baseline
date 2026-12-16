import { describe, expect, it } from "vitest";
import { fileIsTestOnly } from "./file-is-test-only.ts";
import { sourcesRead } from "./sources-read.ts";

// docs/agents/packages.md, "Bad options": a bad option throws a `TypeError` whose message starts
// with the function's name, then `: `, so the line in a log says which call to fix. The name may
// be a `${caller}` or `${factory}` the function was given, when several callers share the check.
type Throw = { message: string; path: string };

// Each exception has the reason its message starts otherwise.
const documentedExceptions: Readonly<Record<string, string>> = {
	"packages/logger/src/logger-level-assert.ts":
		"names the LOG_LEVEL variable a Project sets, and logger.test.ts and logger-default.test.ts assert the whole message",
};

const throwsIn = (path: string, source: string): Throw[] =>
	[...source.matchAll(/new TypeError\(\s*([^\s)])?([^\n]*)/g)].map(
		([, first = "", rest = ""]) => ({
			message: /^[`"']$/.test(first) ? rest : `<${first}${rest}>`,
			path,
		}),
	);

const messageIsNamed = ({ message }: Throw): boolean =>
	/^(?:[a-z][A-Za-z0-9]*|\$\{[A-Za-z]+\}): /.test(message);

const problemsOf = (found: Throw): string[] =>
	messageIsNamed(found) || found.path in documentedExceptions
		? []
		: [
				`${found.path}: a TypeError message must start with the function's name and \`: \` (\`cacheCreate: prefix must not be empty\`), found ${found.message.slice(0, 50)}. Write the message as a literal that starts that way.`,
			];

const thrown = sourcesRead(["packages"], { include: /\/src\/.+\.ts$/ }).flatMap(
	({ path, source }) => (fileIsTestOnly(path) ? [] : throwsIn(path, source)),
);

describe("Package TypeError messages", () => {
	it("finds the TypeErrors of the Packages", () => {
		expect(thrown.length).toBeGreaterThan(50);
	});

	it("starts each message with the function's name", () => {
		expect(thrown.flatMap(problemsOf)).toEqual([]);
	});

	it("keeps each exception in use", () => {
		const unused = Object.keys(documentedExceptions).filter(
			(path) => !thrown.some((found) => found.path === path),
		);
		expect(unused).toEqual([]);
	});

	it("catches a message with no name and one that is not a literal", () => {
		const caller = ["$", "{caller}"].join("");
		const source = [
			'throw new TypeError("cacheCreate: prefix must not be empty");',
			`throw new TypeError(\n\t\`${caller}: queue must come from queueCreate\`,\n);`,
			'throw new TypeError("prefix must not be empty");',
			"throw new TypeError(first);",
			'throw new TypeError("Cache: prefix");',
		].join("\n");
		expect(
			throwsIn("x.ts", source).map((found) => messageIsNamed(found)),
		).toEqual([true, true, false, false, false]);
	});
});
