import { beforeEach, describe, expect, it } from "vitest";
import { featureFlagsServerEvaluationReportCreate } from "./feature-flags-server-evaluation-report.ts";
import { featureFlagsServerTestLogsCapture } from "./feature-flags-server-test-logs.ts";

const { clear, records } = featureFlagsServerTestLogsCapture();

beforeEach(() => {
	clear();
});

const report = featureFlagsServerEvaluationReportCreate({
	providerName: "svc",
	reasons: { "": "blank", KNOWN: "targeting_match" },
});

const evaluationOf = (reason: string | null) => ({
	fallbackReason: null,
	flag: "itemLimit",
	key: "item-limit",
	reason,
	value: 3,
	variant: null,
});

describe("featureFlagsServerEvaluationReportCreate", () => {
	it("maps the service's reason, and an absent one as the service's blank reason", () => {
		report(evaluationOf("KNOWN"));
		report(evaluationOf(null));
		report(evaluationOf("OTHER"));
		expect(
			records.map(
				(record) => record.attributes?.["feature_flag.result.reason"],
			),
		).toEqual(["targeting_match", "blank", "unknown"]);
	});

	it("records no error.type for a read that did not fall back", () => {
		report(evaluationOf("KNOWN"));
		expect(records[0]?.attributes).not.toHaveProperty("error.type");
	});

	it("records a fallback as reason error with its error.type", () => {
		report({ ...evaluationOf("KNOWN"), fallbackReason: "wrongType" });
		expect(records[0]?.attributes).toMatchObject({
			"error.type": "type_mismatch",
			"feature_flag.result.reason": "error",
		});
	});
});
