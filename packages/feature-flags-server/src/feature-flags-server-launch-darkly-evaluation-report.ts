import {
	type FeatureFlagsServerEvaluationReport,
	featureFlagsServerEvaluationReportCreate,
} from "./feature-flags-server-evaluation-report.ts";

// Records each evaluation as the OpenTelemetry `feature_flag.evaluation` event. Never the context.
// LaunchDarkly's reason kinds, and OpenFeature's, as the convention names them.
export const featureFlagsServerLaunchDarklyEvaluationReport: FeatureFlagsServerEvaluationReport =
	featureFlagsServerEvaluationReportCreate({
		providerName: "launchdarkly",
		reasons: {
			CACHED: "cached",
			DEFAULT: "default",
			DISABLED: "disabled",
			ERROR: "error",
			FALLTHROUGH: "default",
			OFF: "disabled",
			RULE_MATCH: "targeting_match",
			SPLIT: "split",
			STALE: "stale",
			STATIC: "static",
			TARGET_MATCH: "targeting_match",
			TARGETING_MATCH: "targeting_match",
		},
	});
