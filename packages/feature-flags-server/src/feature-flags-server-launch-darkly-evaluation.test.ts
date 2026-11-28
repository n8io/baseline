import { type LogRecord, logs } from "@opentelemetry/api";
import { beforeEach, describe, expect, it } from "vitest";
import { featureFlagsServerLaunchDarklyEvaluationRecord } from "./feature-flags-server-launch-darkly-evaluation.ts";

// A global logger provider that keeps every record, as the telemetry preload would export them.
const records: LogRecord[] = [];
const scopes: string[] = [];
logs.setGlobalLoggerProvider({
	getLogger: (scope: string) => {
		scopes.push(scope);
		return {
			emit: (record: LogRecord) => records.push(record),
			enabled: () => true,
		};
	},
});

beforeEach(() => {
	records.length = 0;
	scopes.length = 0;
});

describe("featureFlagsServerLaunchDarklyEvaluationRecord", () => {
	it("emits a feature_flag.evaluation log record with the convention's attributes", () => {
		featureFlagsServerLaunchDarklyEvaluationRecord({
			key: "checkout-redesign",
			providerName: "launchdarkly",
			reason: "targeting_match",
			value: true,
		});
		expect(scopes).toEqual(["@n8io/baseline-feature-flags-server"]);
		expect(records[0]?.eventName).toBe("feature_flag.evaluation");
		expect(records[0]?.attributes).toEqual({
			"feature_flag.key": "checkout-redesign",
			"feature_flag.provider.name": "launchdarkly",
			"feature_flag.result.reason": "targeting_match",
			"feature_flag.result.value": true,
		});
	});

	it("records the variant and not the value when the service gave a variant", () => {
		featureFlagsServerLaunchDarklyEvaluationRecord({
			key: "hero-copy",
			value: true,
			variant: "b",
		});
		expect(records[0]?.attributes).toEqual({
			"feature_flag.key": "hero-copy",
			"feature_flag.result.variant": "b",
		});
	});

	it("records a number as the value, when the service gave no variant", () => {
		featureFlagsServerLaunchDarklyEvaluationRecord({
			key: "item-limit",
			value: 3,
		});
		expect(records[0]?.attributes).toEqual({
			"feature_flag.key": "item-limit",
			"feature_flag.result.value": 3,
		});
	});

	it("never records an object or a string as the value", () => {
		featureFlagsServerLaunchDarklyEvaluationRecord({
			key: "a",
			value: { big: true },
		});
		featureFlagsServerLaunchDarklyEvaluationRecord({
			key: "b",
			value: "jane@example.com",
		});
		expect(records.map((record) => record.attributes)).toEqual([
			{ "feature_flag.key": "a" },
			{ "feature_flag.key": "b" },
		]);
	});

	it("sets error.type on a failure", () => {
		featureFlagsServerLaunchDarklyEvaluationRecord({
			errorType: "flag_not_found",
			key: "gone",
			reason: "error",
		});
		expect(records[0]?.attributes).toMatchObject({
			"error.type": "flag_not_found",
			"feature_flag.result.reason": "error",
		});
	});
});
