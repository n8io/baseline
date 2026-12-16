import { describe, expect, it } from "vitest";
import { fileIsTestOnly } from "./file-is-test-only.ts";
import { sourcesRead } from "./sources-read.ts";

// docs/agents/packages.md, "Spans and metrics": a Package names each instrument
// `baseline.<package>.<entity>.<what>` in snake_case, with a description in glossary terms and no
// full stop, and never a unit in the name (the `unit` option holds it).
type Instrument = { description: string | null; name: string; path: string };

// The one name that is not the Package's: telemetry times Use cases, so the name is the Use case's.
const documentedExceptions: Readonly<Record<string, string>> = {
	"baseline.use_case.duration":
		"telemetry's histogram is named for the Use case it times (packages.md, Spans and metrics)",
};

const unitWords = new Set(["bytes", "milliseconds", "ms", "seconds"]);

const instrumentPattern =
	/\.create(?:Counter|Histogram|UpDownCounter|Gauge|Observable\w+)\(\s*"([^"]*)"\s*(?:,\s*\{((?:[^{}]|\{[^{}]*\})*)\})?/g;

const instrumentsIn = (path: string, source: string): Instrument[] =>
	[...source.matchAll(instrumentPattern)].map(
		([, name = "", options = ""]) => ({
			description: /\bdescription:\s*"([^"]*)"/.exec(options)?.[1] ?? null,
			name,
			path,
		}),
	);

// `queue`, or `error_tracking` for the folder `error-tracking`.
const snakeOf = (folder: string): string => folder.replaceAll("-", "_");

const problemsOf = ({ description, name, path }: Instrument): string[] => {
	const folder = path.split("/")[1] ?? "";
	const prefix = `baseline.${snakeOf(folder)}.`;
	const segments = name.split(".").slice(2);
	return [
		...(name in documentedExceptions ||
		(name.startsWith(prefix) &&
			segments.length > 0 &&
			segments.every((segment) =>
				/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(segment),
			))
			? []
			: [
					`${path}: "${name}" must be ${prefix}<entity>.<what>, dot-separated, each segment in snake_case.`,
				]),
		...(segments.some((segment) =>
			segment.split("_").some((word) => unitWords.has(word)),
		)
			? [
					`${path}: "${name}" has a unit in its name. Drop it and put the unit in the \`unit\` option (\`ms\`, \`s\`, \`By\`).`,
				]
			: []),
		...(description === null || description.trim() === ""
			? [
					`${path}: "${name}" has no description. Add a \`description\` option in glossary terms.`,
				]
			: []),
		...(description?.trim().endsWith(".") === true
			? [
					`${path}: the description of "${name}" ends with a full stop. Remove it.`,
				]
			: []),
	];
};

const instruments = sourcesRead(["packages"], {
	include: /\/src\/.+\.ts$/,
}).flatMap(({ path, source }) =>
	fileIsTestOnly(path) ? [] : instrumentsIn(path, source),
);

describe("Package metric names", () => {
	it("finds the instruments of the Packages", () => {
		expect(instruments.length).toBeGreaterThan(5);
	});

	it("names and describes every instrument as packages.md says", () => {
		expect(instruments.flatMap(problemsOf)).toEqual([]);
	});

	it("catches a name, a unit and a description that break the rule", () => {
		const bad = instrumentsIn(
			"packages/error-tracking/src/x.ts",
			'm.createCounter("baseline.errors.Total_ms", { description: "Sent." })',
		);
		expect(bad.flatMap(problemsOf)).toHaveLength(3);
		const good = instrumentsIn(
			"packages/error-tracking/src/x.ts",
			'm.createGauge(\n"baseline.error_tracking.queue.count",\n{ advice: { a: 1 }, description: "Sent" },\n)',
		);
		expect(good.flatMap(problemsOf)).toEqual([]);
	});
});
