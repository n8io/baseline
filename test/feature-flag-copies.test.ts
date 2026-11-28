import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// docs/agents/packages.md "Shared helpers": feature-flags-server copies telemetry's flag-evaluation record
// so it never depends on telemetry. The two copies must stay in step, so this test compares them
// after normalising what must differ: each file's own names for the type and the record function
// (telemetry exports `TelemetryFeatureFlagEvaluation`, feature-flags-server keeps a private `Evaluation`),
// the instrumentation scope (`telemetryScope` against the literal), the `export` keywords, the
// `//` comments (they do not ship; the JSDoc does), and whitespace. Its imports must match too,
// except the scope import, which the scope normalisation already covers.
const copies = {
	telemetry: "packages/telemetry/src/telemetry-feature-flag.ts",
	featureFlags:
		"packages/feature-flags-server/src/feature-flags-server-launch-darkly-evaluation.ts",
};

const sharedRead = (
	file: string,
): { otelImport: string; declarations: string } => {
	const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
	const otelImport =
		/^import \{ logs, SeverityNumber \} from "@opentelemetry\/api";$/m.exec(
			text,
		)?.[0] ?? "(no @opentelemetry/api import)";
	const declarations = text
		.replace(/^import .*$/gm, "")
		.replace(/^const scope = .*;$/m, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\bexport /g, "")
		.replace(/\bTelemetryFeatureFlagEvaluation\b|\bEvaluation\b/g, "EVALUATION")
		.replace(
			/\btelemetryFeatureFlagEvaluationRecord\b|\bfeatureFlagsServerLaunchDarklyEvaluationRecord\b/g,
			"RECORD",
		)
		.replace(/\btelemetryScope\b|\bscope\b/g, "SCOPE")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "")
		.join("\n");
	return { otelImport, declarations };
};

const drift = (what: string): string =>
	`${copies.telemetry} and ${copies.featureFlags} have drifted (${what}). Each header says to keep the two in step: make the same change in both, then re-run this test.`;

describe("feature-flag evaluation copies", () => {
	it("keep the same @opentelemetry/api import", () => {
		const telemetry = sharedRead(copies.telemetry);
		const featureFlags = sharedRead(copies.featureFlags);

		expect(
			telemetry.otelImport,
			drift("the @opentelemetry/api import differs"),
		).toBe(featureFlags.otelImport);
	});

	it("keep the same flag-evaluation record logic", () => {
		const featureFlags = sharedRead(copies.featureFlags).declarations;

		// Non-vacuous: the normalisation must have left the record code in place to compare.
		expect(featureFlags).toContain("feature_flag.evaluation");
		expect(
			sharedRead(copies.telemetry).declarations,
			drift(
				"the type or the record function differs after normalising names, scope, exports, comments and whitespace",
			),
		).toBe(featureFlags);
	});
});
