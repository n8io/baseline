import { FliptClient } from "@flipt-io/flipt-client-js/node";
import type {
	FeatureFlagDefinitions,
	FeatureFlagKinds,
	FeatureFlags,
} from "@n8io/baseline-feature-flags";
import {
	featureFlagsOptionsStringRequire,
	featureFlagsOptionsTimeoutMsResolve,
	featureFlagsServerCreate,
} from "@n8io/baseline-feature-flags/adapter";
import { sharedIntegerAssert, sharedTimerMaxMs } from "@n8io/baseline-shared";
import { featureFlagsServerFliptEvaluationReport } from "./feature-flags-server-flipt-evaluation-report.ts";
import { featureFlagsServerFliptSourceCreate } from "./feature-flags-server-flipt-source.ts";
import { featureFlagsServerFliptSourceOptionsCreate } from "./feature-flags-server-flipt-source-options.ts";
import type { FeatureFlagsServerFliptOptions } from "./feature-flags-server-flipt-types.ts";
import { featureFlagsServerFliptVendorAssert } from "./feature-flags-server-flipt-vendor.ts";
import {
	featureFlagsServerLogFallback,
	featureFlagsServerLogRecovered,
} from "./feature-flags-server-log.ts";

const factory = "featureFlagsServerFliptCreate";

/**
 * The server's flags backed by Flipt, on its own client in streaming mode, so a change in Flipt
 * reaches the next read. Never throws once open and never blocks boot: `ready` settles
 * `connected`, `failed` or `timeout`, and reads return fallbacks until it is connected. A start
 * Flipt did not answer is tried again every `retryMs`. `close()` stops the client.
 */
export const featureFlagsServerFliptCreate = <
	const D extends FeatureFlagDefinitions,
	const K extends FeatureFlagKinds = Record<never, never>,
>({
	clientToken,
	entityKind,
	environment,
	flags,
	namespace,
	onFallback,
	readyTimeoutMs,
	retryMs,
	url,
	vendor,
}: FeatureFlagsServerFliptOptions<D, K>): FeatureFlags<D, K> => {
	featureFlagsOptionsStringRequire({ factory, name: "url", value: url });
	if (clientToken != null) {
		featureFlagsOptionsStringRequire({
			factory,
			name: "clientToken",
			value: clientToken,
		});
	}
	featureFlagsServerFliptVendorAssert({ factory, vendor });
	const timeoutMs = featureFlagsOptionsTimeoutMsResolve({
		factory,
		readyTimeoutMs,
	});
	if (retryMs != null) {
		sharedIntegerAssert({
			caller: factory,
			max: sharedTimerMaxMs,
			min: 1,
			name: "retryMs",
			value: retryMs,
		});
	}
	const resolved = featureFlagsServerFliptSourceOptionsCreate({
		clientToken,
		entityKind,
		environment,
		namespace,
		retryMs,
		url,
		vendor,
	});
	return featureFlagsServerCreate<D, K>({
		flags,
		onEvaluation: featureFlagsServerFliptEvaluationReport,
		onFallback: onFallback ?? featureFlagsServerLogFallback,
		onRecovered: featureFlagsServerLogRecovered,
		source: featureFlagsServerFliptSourceCreate({
			entityKind: resolved.entityKind,
			open: () => FliptClient.init(resolved.clientOptions),
			readyTimeoutMs: timeoutMs,
			retryMs: resolved.retryMs,
		}),
	});
};
