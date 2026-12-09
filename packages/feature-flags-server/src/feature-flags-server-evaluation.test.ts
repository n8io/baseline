import { beforeEach, describe, expect, it } from "vitest";
import { featureFlagsServerEvaluationRecord } from "./feature-flags-server-evaluation.ts";
import { featureFlagsServerTestLogsCapture } from "./feature-flags-server-test-logs.ts";

const { clear, records, scopes } = featureFlagsServerTestLogsCapture();

beforeEach(() => {
	clear();
});

describe("featureFlagsServerEvaluationRecord", () => {
	it("emits a feature_flag.evaluation log record with the convention's attributes", () => {
		featureFlagsServerEvaluationRecord({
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
		featureFlagsServerEvaluationRecord({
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
		featureFlagsServerEvaluationRecord({
			key: "item-limit",
			value: 3,
		});
		expect(records[0]?.attributes).toEqual({
			"feature_flag.key": "item-limit",
			"feature_flag.result.value": 3,
		});
	});

	it("never records an object or a string as the value", () => {
		featureFlagsServerEvaluationRecord({
			key: "a",
			value: { big: true },
		});
		featureFlagsServerEvaluationRecord({
			key: "b",
			value: "jane@example.com",
		});
		expect(records.map((record) => record.attributes)).toEqual([
			{ "feature_flag.key": "a" },
			{ "feature_flag.key": "b" },
		]);
	});

	it("sets error.type on a failure", () => {
		featureFlagsServerEvaluationRecord({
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
