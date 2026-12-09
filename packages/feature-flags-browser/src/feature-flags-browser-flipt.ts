import {
	type ClientOptions,
	FliptClient,
} from "@flipt-io/flipt-client-js/browser";
import type {
	FeatureFlagContext,
	FeatureFlagDefinitions,
	FeatureFlagKinds,
	FeatureFlagsClient,
	FeatureFlagsOnFallback,
} from "@n8io/baseline-feature-flags";
import {
	featureFlagsClientCreate,
	featureFlagsContextFreeze,
	featureFlagsOptionsStringRequire,
	featureFlagsOptionsTimeoutMsResolve,
} from "@n8io/baseline-feature-flags/adapter";
import { sharedIntegerAssert, sharedTimerMaxMs } from "@n8io/baseline-shared";
import { featureFlagsBrowserFliptSourceCreate } from "./feature-flags-browser-flipt-source.ts";
import { featureFlagsBrowserFliptVendorAssert } from "./feature-flags-browser-flipt-vendor.ts";

/**
 * Flipt's own client options, named as its client names them, without the ones this Package sets
 * or that would do nothing: `url`, `environment`, `namespace`, `fetchMode` (always streaming),
 * `updateInterval` and `authentication` (the browser holds no token). Outside this Package's
 * contract: moving off Flipt deletes it. Not exported from the Package: write the object inline
 * where `featureFlagsBrowserFliptCreate` takes it.
 */
type FeatureFlagsBrowserFliptVendorOptions = Omit<
	ClientOptions,
	| "authentication"
	| "environment"
	| "fetchMode"
	| "namespace"
	| "updateInterval"
	| "url"
>;

/** What `featureFlagsBrowserFliptCreate` takes. */
export type FeatureFlagsBrowserFliptOptions<
	D extends FeatureFlagDefinitions,
	K extends FeatureFlagKinds,
> = {
	/** The one context this client starts with. Replace it whole with `contextSet`. */
	readonly context: FeatureFlagContext<K>;
	/** The kind whose `id` is Flipt's entity id, which percentage rollouts bucket by. Default `actor`. A context without it has the entity id `""`. */
	readonly entityKind?: string | null;
	/** Flipt v2's environment. Default `default`. */
	readonly environment?: string | null;
	readonly flags: D;
	readonly kinds?: K | null;
	/** Flipt's namespace. Default `default`. */
	readonly namespace?: string | null;
	/** Called with each fallback a read returns, to log it. A throw is ignored. */
	readonly onFallback?: FeatureFlagsOnFallback | null;
	/** How long `ready` waits for Flipt before it settles `timeout`. Default 2000. A value that is not a whole number of milliseconds from 1 up throws a `TypeError`. */
	readonly readyTimeoutMs?: number | null;
	/** How long to wait before trying again when Flipt did not answer at start or between tries. Default 5000. Same rule as `readyTimeoutMs`. */
	readonly retryMs?: number | null;
	/**
	 * Where the browser reaches Flipt, such as `/flags`. The browser's stream cannot send an
	 * authorization header, so this is a same-origin route that adds a read-only token, never
	 * Flipt itself when it needs one. An empty one throws a `TypeError`.
	 */
	readonly url: string;
	/** Settings only Flipt has, passed to its client. A key this Package sets itself throws a `TypeError`. */
	readonly vendor?: FeatureFlagsBrowserFliptVendorOptions | null;
};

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
