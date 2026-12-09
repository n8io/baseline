import {
	type FeatureFlagsServerEvaluationReport,
	featureFlagsServerEvaluationReportCreate,
} from "./feature-flags-server-evaluation-report.ts";

// Records each evaluation as the OpenTelemetry `feature_flag.evaluation` event. Never the context.
// Flipt's evaluation reasons as the convention names them.
export const featureFlagsServerFliptEvaluationReport: FeatureFlagsServerEvaluationReport =
	featureFlagsServerEvaluationReportCreate({
		providerName: "flipt",
		reasons: {
			DEFAULT_EVALUATION_REASON: "default",
			ERROR_EVALUATION_REASON: "error",
			FLAG_DISABLED_EVALUATION_REASON: "disabled",
			MATCH_EVALUATION_REASON: "targeting_match",
			UNKNOWN_EVALUATION_REASON: "unknown",
		},
	});
