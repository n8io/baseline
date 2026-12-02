import { createStackParser, type StackParser } from "@sentry/core";
import { nodeStackLineParser } from "@sentry/core/server";

/** Parses a stack string into frames, as the report and the client both need. */
export const errorTrackingStackParser: StackParser = createStackParser(
	nodeStackLineParser(),
);
