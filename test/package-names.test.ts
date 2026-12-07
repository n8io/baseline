import { describe, expect, it } from "vitest";
import { sourcesRead } from "./sources-read.ts";

// docs/agents/packages.md: a duration is milliseconds and its name ends in `Ms`; an exported
// predicate names its subject first, then `Is`, `Has` or `Can`.
type Source = { path: string; source: string };

const packageSourcesRead = (): Source[] =>
	sourcesRead(["packages"], {
		include: /\/src\/[^/]+\.ts$/,
		exclude: /\.test\.ts$|-test-|\.contract\.ts$/,
	});

// A duration-shaped property that is a number and does not end in `Ms`.
const durationWord =
	/(timeout|deadline|ttl|interval|delay|duration|seconds|millis)/i;
const propertyPattern =
	/^\s*(?:readonly )?(\w+)\??:\s*(?:number|\(\) => number)\b/gm;

// Names a vendor or a wire format fixes: Node's server options, OpenTelemetry's batch options,
// pg-boss's `expireInSeconds` and OAuth's `expires_in` seconds. Each is one bounded exception.
const vendorNames = new Set([
	"accessTtlSeconds",
	"exportIntervalMillis",
	"exportTimeoutMillis",
	"expireInSeconds",
	"expiresInSeconds",
	"headersTimeout",
	"keepAliveTimeout",
	"requestTimeout",
	"scheduledDelayMillis",
]);

const durationMisses = (source: Source): string[] =>
	[...source.source.matchAll(propertyPattern)]
		.map((match) => match[1] ?? "")
		.filter(
			(name) =>
				durationWord.test(name) &&
				!name.endsWith("Ms") &&
				!vendorNames.has(name),
		)
		.map((name) => `${source.path}: ${name}`);

const predicateMisses = (source: Source): string[] =>
	[
		...source.source.matchAll(
			/^export (?:async )?(?:function|const) ((?:is|has|can)[A-Z]\w*)/gm,
		),
	].map((match) => `${source.path}: ${match[1] ?? ""}`);

describe("Package names", () => {
	const sources = packageSourcesRead();

	it("reads the Packages' sources", () => {
		expect(sources.length).toBeGreaterThan(100);
	});

	it("ends every duration name in Ms", () => {
		expect(sources.flatMap(durationMisses)).toEqual([]);
	});

	it("names an exported predicate subject first, never isX, hasX or canX", () => {
		expect(sources.flatMap(predicateMisses)).toEqual([]);
	});

	it("catches a duration without the suffix", () => {
		const source = {
			path: "x.ts",
			source: "type A = {\n\ttimeout: number;\n}",
		};

		expect(durationMisses(source)).toEqual(["x.ts: timeout"]);
	});

	it("catches a predicate that starts with is", () => {
		const source = {
			path: "x.ts",
			source: "export const isAlive = () => true;",
		};

		expect(predicateMisses(source)).toEqual(["x.ts: isAlive"]);
	});
});
