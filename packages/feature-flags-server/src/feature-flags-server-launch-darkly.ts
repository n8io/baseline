import { LaunchDarklyProvider } from "@launchdarkly/openfeature-node-server";
import type {
	FeatureFlagDefinitions,
	FeatureFlagKinds,
	FeatureFlags,
	FeatureFlagsReadyStatus,
} from "@n8io/baseline-feature-flags";
import {
	type FeatureFlagsServerSource,
	featureFlagsOptionsDomainCreate,
	featureFlagsOptionsStringRequire,
	featureFlagsOptionsTimeoutMsResolve,
	featureFlagsServerCreate,
} from "@n8io/baseline-feature-flags/adapter";
import { sharedTimeRace } from "@n8io/baseline-shared";
import {
	type EvaluationContext,
	type JsonValue,
	NOOP_PROVIDER,
	OpenFeature,
} from "@openfeature/server-sdk";
import { featureFlagsServerLaunchDarklyContext } from "./feature-flags-server-launch-darkly-context.ts";
import { featureFlagsServerLaunchDarklyEvaluationReport } from "./feature-flags-server-launch-darkly-evaluation-report.ts";
import { featureFlagsServerLaunchDarklyRead } from "./feature-flags-server-launch-darkly-read.ts";
import type { FeatureFlagsServerLaunchDarklyOptions } from "./feature-flags-server-launch-darkly-types.ts";
import {
	featureFlagsServerLogFallback,
	featureFlagsServerLogRecovered,
} from "./feature-flags-server-log.ts";
import { featureFlagsServerLoggerDefault as logger } from "./feature-flags-server-logger-default.ts";

// Bounds close(), so shutdown never waits long on LaunchDarkly delivering its last events.
const closeTimeoutMs = 2000;

const statusAfter = async ({
	pending,
	timeoutMs,
}: {
	pending: Promise<unknown>;
	timeoutMs: number;
}): Promise<FeatureFlagsReadyStatus> => {
	return sharedTimeRace({
		ms: timeoutMs,
		value: "timeout" as const,
		work: pending.then(
			() => "connected" as const,
			() => "failed" as const,
		),
	});
};

/**
 * The server's flags backed by LaunchDarkly, through its OpenFeature provider in a domain of its
 * own. Never throws and never blocks boot: `ready` settles `connected`, `failed` or `timeout`, and
 * reads return fallbacks until it is connected. `close()` closes only this instance.
 */
export const featureFlagsServerLaunchDarklyCreate = <
	const D extends FeatureFlagDefinitions,
	const K extends FeatureFlagKinds = Record<never, never>,
>({
	flags,
	onFallback,
	readyTimeoutMs,
	sdkKey,
	vendor,
}: FeatureFlagsServerLaunchDarklyOptions<D, K>): FeatureFlags<D, K> => {
	featureFlagsOptionsStringRequire({
		factory: "featureFlagsServerLaunchDarklyCreate",
		name: "sdkKey",
		value: sdkKey,
	});
	const timeoutMs = featureFlagsOptionsTimeoutMsResolve({
		factory: "featureFlagsServerLaunchDarklyCreate",
		readyTimeoutMs,
	});
	const domain = featureFlagsOptionsDomainCreate();
	// Opens with an unbounded init wait: `ready` gives up on its own timer, and the SDK keeps
	// trying, so a slow LaunchDarkly still connects later.
	const provider = new LaunchDarklyProvider(sdkKey, vendor ?? {}, "forever");
	const opened = OpenFeature.setProviderAndWait(domain, provider);
	const client = OpenFeature.getClient(domain);
	const source: FeatureFlagsServerSource = {
		close: async () => {
			// Only this instance's provider: the global OpenFeature.close() would close every other
			// instance's too. Closing first lets the flush finish before the domain is unbound.
			await sharedTimeRace({
				ms: closeTimeoutMs,
				value: undefined,
				work: provider.onClose().catch((err: unknown) => {
					logger().warn(
						{ err },
						"Feature flag provider did not close cleanly; shutdown goes on and recent events may be unsent",
					);
				}),
			});
			OpenFeature.setProvider(domain, NOOP_PROVIDER);
		},
		read: async ({ context, fallback, key }) => {
			const evaluationContext: EvaluationContext =
				featureFlagsServerLaunchDarklyContext(context);
			switch (typeof fallback) {
				case "boolean":
					return featureFlagsServerLaunchDarklyRead(
						await client.getBooleanDetails(key, fallback, evaluationContext),
					);
				case "number":
					return featureFlagsServerLaunchDarklyRead(
						await client.getNumberDetails(key, fallback, evaluationContext),
					);
				case "string":
					return featureFlagsServerLaunchDarklyRead(
						await client.getStringDetails(key, fallback, evaluationContext),
					);
				case "object":
					return featureFlagsServerLaunchDarklyRead(
						await client.getObjectDetails(
							key,
							// boundary: an object flag's fallback is JSON, as LaunchDarkly stores it
							fallback as JsonValue,
							evaluationContext,
						),
					);
				default:
					return { found: false, reason: "wrongType" };
			}
		},
		ready: statusAfter({
			pending: opened,
			timeoutMs,
		}),
	};
	return featureFlagsServerCreate<D, K>({
		flags,
		onEvaluation: featureFlagsServerLaunchDarklyEvaluationReport,
		onFallback: onFallback ?? featureFlagsServerLogFallback,
		onRecovered: featureFlagsServerLogRecovered,
		source,
	});
};
