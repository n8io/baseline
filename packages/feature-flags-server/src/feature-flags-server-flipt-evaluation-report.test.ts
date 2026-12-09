import { beforeEach, describe, expect, it } from "vitest";
import { featureFlagsServerFliptEvaluationReport } from "./feature-flags-server-flipt-evaluation-report.ts";
import { featureFlagsServerTestLogsCapture } from "./feature-flags-server-test-logs.ts";

const { clear, records } = featureFlagsServerTestLogsCapture();

beforeEach(() => {
	clear();
});

const evaluationOf = (reason: string | null) => ({
	fallbackReason: null,
	flag: "itemLimit",
	key: "item-limit",
	reason,
	value: 3,
	variant: null,
});

describe("featureFlagsServerFliptEvaluationReport", () => {
	it.each([
		["MATCH_EVALUATION_REASON", "targeting_match"],
		["DEFAULT_EVALUATION_REASON", "default"],
		["FLAG_DISABLED_EVALUATION_REASON", "disabled"],
		["ERROR_EVALUATION_REASON", "error"],
		["UNKNOWN_EVALUATION_REASON", "unknown"],
		["SOMETHING_NEW", "unknown"],
		[null, "unknown"],
	])(
		"names Flipt's reason %s as %s, under the provider flipt",
		(reason, named) => {
			featureFlagsServerFliptEvaluationReport(evaluationOf(reason));
			expect(records[0]?.attributes).toEqual({
				"feature_flag.key": "item-limit",
				"feature_flag.provider.name": "flipt",
				"feature_flag.result.reason": named,
				"feature_flag.result.value": 3,
			});
		},
	);
});
