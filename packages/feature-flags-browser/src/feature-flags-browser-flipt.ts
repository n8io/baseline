import {
	type ClientOptions,
	FliptClient,
} from "@flipt-io/flipt-client-js/browser";
import type {
	FeatureFlagDefinitions,
	FeatureFlagKinds,
	FeatureFlagsClient,
} from "@n8io/baseline-feature-flags";
import {
	featureFlagsClientCreate,
	featureFlagsContextFreeze,
	featureFlagsOptionsStringRequire,
	featureFlagsOptionsTimeoutMsResolve,
} from "@n8io/baseline-feature-flags/adapter";
import { sharedIntegerAssert, sharedTimerMaxMs } from "@n8io/baseline-shared";
import { featureFlagsBrowserFliptSourceCreate } from "./feature-flags-browser-flipt-source.ts";
import type { FeatureFlagsBrowserFliptOptions } from "./feature-flags-browser-flipt-types.ts";
import { featureFlagsBrowserFliptVendorAssert } from "./feature-flags-browser-flipt-vendor.ts";

const factory = "featureFlagsBrowserFliptCreate";
const retryMsDefault = 5000;
// boundary: the client's types leave its FetchMode enum out, so the member is named by its value
const fetchModeStreaming = "streaming" as ClientOptions["fetchMode"];

/**
 * Opens the browser's flags on Flipt with live updates (its streaming mode). It never throws once
 * open: until `ready` settles `connected`, and whenever Flipt cannot answer, reads return each
 * flag's declared fallback. A start Flipt did not answer is tried again every `retryMs`.
 */
export const featureFlagsBrowserFliptCreate = <
	const D extends FeatureFlagDefinitions,
	const K extends FeatureFlagKinds = Record<never, never>,
>({
	context,
	entityKind,
	environment,
	flags,
	namespace,
	onFallback,
	readyTimeoutMs,
	retryMs,
	url,
	vendor,
}: FeatureFlagsBrowserFliptOptions<D, K>): FeatureFlagsClient<D, K> => {
	featureFlagsOptionsStringRequire({ factory, name: "url", value: url });
	featureFlagsBrowserFliptVendorAssert({ factory, vendor });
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
	return featureFlagsClientCreate<D, K>({
		flags,
		onFallback: onFallback ?? null,
		source: featureFlagsBrowserFliptSourceCreate({
			context: featureFlagsContextFreeze(context),
			entityKind: entityKind ?? "actor",
			open: () =>
				FliptClient.init({
					...vendor,
					environment: environment ?? "default",
					fetchMode: fetchModeStreaming,
					namespace: namespace ?? "default",
					url,
				}),
			readyTimeoutMs: timeoutMs,
			retryMs: retryMs ?? retryMsDefault,
		}),
	});
};
