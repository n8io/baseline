import { describe, expect, it } from "vitest";
import { sourcesRead } from "./sources-read.ts";

// docs/agents/packages.md and apps/app/docs/agents/tracing.md: the telemetry Package is the only code that starts a
// span. A bounded context or another Package times a step with `telemetrySpanRun`, whose name is `<useCase> <step>`:
// the Use case's name, a space, then a lower-case step word, never an id or input.
const ownerPath = /^packages\/telemetry\/src\//;
const startsSpan = /\.(?:startSpan|startActiveSpan)\(|\.getTracer\(/;
const spanRunName =
	/telemetrySpanRun(?:Server)?\(\s*(?:\{\s*name:\s*)?"([^"]*)"/g;
const stepName = /^[a-z][A-Za-z]*(?: [a-z][a-z-]*)+$/;

const sources = sourcesRead(["apps/app/src", "packages"], {
	exclude: /\.test\.tsx?$|\/test-/,
});

describe("OpenTelemetry span owners", () => {
	it("reads source files", () => {
		expect(sources.length).toBeGreaterThan(100);
	});

	it("starts a span only inside the telemetry Package", () => {
		expect(
			sources
				.filter(({ path }) => !ownerPath.test(path))
				.filter(({ source }) => startsSpan.test(source))
				.map(({ path }) => path),
		).toEqual([]);
	});

	it("names each telemetrySpanRun step `<useCase> <step>`", () => {
		expect(
			sources
				.filter(({ path }) => !ownerPath.test(path))
				.flatMap(({ path, source }) =>
					[...source.matchAll(spanRunName)]
						.map(([, name = ""]) => name)
						.filter((name) => !stepName.test(name))
						.map((name) => `${path}: "${name}"`),
				),
		).toEqual([]);
	});

	it("tells a step name from an id", () => {
		expect(stepName.test("invoiceImport parse")).toBe(true);
		expect(stepName.test("invoiceImport parse 42")).toBe(false);
		expect(stepName.test("parse")).toBe(false);
	});
});
