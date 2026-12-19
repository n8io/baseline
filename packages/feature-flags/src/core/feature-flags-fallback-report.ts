import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
import type {
	FeatureFlagFallback,
	FeatureFlagsOnFallback,
} from "./feature-flags-resolve-types.ts";

/**
 * Passes a fallback to the Project's logger. A logger that throws, or returns a rejected Promise,
 * must not fail a read.
 */
export const featureFlagsFallbackReport = ({
	fallback,
	onFallback,
}: {
	fallback: FeatureFlagFallback;
	onFallback: FeatureFlagsOnFallback | null | undefined;
}): void => {
	try {
		void sharedPromiseIgnoreFailure({
			promise: Promise.resolve(onFallback?.(fallback)),
			reason:
				"onFallback is the logger, so a failure of it has nowhere to be reported",
		});
	} catch {
		// A logger that throws must not fail a read.
	}
};
