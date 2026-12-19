import type { FeatureFlagFallback } from "@n8io/baseline-feature-flags";
import { featureFlagsServerLoggerDefault as logger } from "./feature-flags-server-logger-default.ts";

/** The default `onFallback`: logs the flag, its key and why at warn. */
export const featureFlagsServerLogFallback = ({
	flag,
	key,
	reason,
}: FeatureFlagFallback): void => {
	logger().warn(
		{ flag, key, reason },
		"Feature flag evaluation failed; the flag serves its default",
	);
};

/** The default `onRecovered`: logs that the flag service answers again. */
export const featureFlagsServerLogRecovered = (): void => {
	logger().info("Feature flag service answers again");
};
