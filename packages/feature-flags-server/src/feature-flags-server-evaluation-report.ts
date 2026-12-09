import type { FeatureFlagFallbackReason } from "@n8io/baseline-feature-flags";
import type { FeatureFlagEvaluation } from "@n8io/baseline-feature-flags/adapter";
import { featureFlagsServerEvaluationRecord } from "./feature-flags-server-evaluation.ts";

// The convention's error.type for each fallback. A read that failed is reason "error".
const errorTypes: Readonly<Record<FeatureFlagFallbackReason, string>> = {
	closed: "general",
	notFound: "flag_not_found",
	notInValues: "parse_error",
	notReady: "provider_not_ready",
	schemaFailed: "parse_error",
	vendorError: "general",
	wrongType: "type_mismatch",
};

/** Records one evaluation as telemetry: what `onEvaluation` takes. */
export type FeatureFlagsServerEvaluationReport = (
	evaluation: FeatureFlagEvaluation,
) => void;

/**
 * Makes the `onEvaluation` callback for one flag service: each evaluation is recorded as the
 * OpenTelemetry `feature_flag.evaluation` event, never with the context. `providerName` names the
 * service (`launchdarkly`, `flipt`), and `reasons` maps the service's own reasons onto the
 * convention's (`targeting_match`, `default`, `disabled`...); one it does not list is `unknown`.
 */
export const featureFlagsServerEvaluationReportCreate =
	({
		providerName,
		reasons,
	}: {
		providerName: string;
		reasons: Readonly<Record<string, string>>;
	}): FeatureFlagsServerEvaluationReport =>
	({
		fallbackReason,
		key,
		reason,
		value,
		variant,
	}: FeatureFlagEvaluation): void => {
		featureFlagsServerEvaluationRecord({
			errorType:
				fallbackReason === null ? null : (errorTypes[fallbackReason] ?? null),
			key,
			providerName,
			reason:
				fallbackReason === null
					? (reasons[reason ?? ""] ?? "unknown")
					: "error",
			value,
			variant,
		});
	};
