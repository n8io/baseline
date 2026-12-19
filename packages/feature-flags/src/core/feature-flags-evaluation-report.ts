import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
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
		void sharedPromiseIgnoreFailure({
			promise: Promise.resolve(onEvaluation?.(evaluation)),
			reason:
				"onEvaluation is the recorder, so a failure of it has nowhere to be reported",
		});
	} catch {
		// A recorder that throws must not fail a read.
	}
};
