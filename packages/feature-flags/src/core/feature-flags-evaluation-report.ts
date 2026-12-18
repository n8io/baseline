import type { FeatureFlagEvaluation } from "./feature-flags-resolve-types.ts";

/** Passes an evaluation to telemetry. A recorder that throws must not fail a read. */
export const featureFlagsEvaluationReport = ({
	evaluation,
	onEvaluation,
}: {
	evaluation: FeatureFlagEvaluation;
	onEvaluation:
		| ((evaluation: FeatureFlagEvaluation) => unknown)
		| null
		| undefined;
}): void => {
	try {
		// biome-ignore lint/plugin: onEvaluation is the recorder, so a failure of it has nowhere to be reported
		Promise.resolve(onEvaluation?.(evaluation)).catch(() => undefined);
	} catch {
		// A recorder that throws must not fail a read.
	}
};
