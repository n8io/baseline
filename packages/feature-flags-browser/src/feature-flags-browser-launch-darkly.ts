import type { LDOptions } from "@launchdarkly/js-client-sdk";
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
	featureFlagsOptionsDomainCreate,
	featureFlagsOptionsStringRequire,
	featureFlagsOptionsTimeoutMsResolve,
} from "@n8io/baseline-feature-flags/adapter";
import { LaunchDarklyClientProvider } from "@openfeature/launchdarkly-client-provider";
import { featureFlagsBrowserLaunchDarklySourceCreate } from "./feature-flags-browser-launch-darkly-source.ts";

/**
 * LaunchDarkly's own browser SDK options, named as its SDK names them. `streaming` is left out:
 * live updates need it, so it is always on. Outside this Package's contract: moving off
 * LaunchDarkly deletes it. Not exported from the Package (only `featureFlagsBrowserLaunchDarklyOrigins`
 * shares it inside): write the object inline where `featureFlagsBrowserLaunchDarklyCreate` takes it.
 */
export type FeatureFlagsBrowserLaunchDarklyVendorOptions = Omit<
	LDOptions,
	"streaming"
>;

/** What `featureFlagsBrowserLaunchDarklyCreate` takes. */
export type FeatureFlagsBrowserLaunchDarklyOptions<
	D extends FeatureFlagDefinitions,
	K extends FeatureFlagKinds,
> = {
	/** LaunchDarkly's client-side ID for the environment. It is public by design. An empty one throws a `TypeError`. */
	readonly clientSideId: string;
	/** The one context this client starts with. Replace it whole with `contextSet`. */
	readonly context: FeatureFlagContext<K>;
	readonly flags: D;
	readonly kinds?: K | null;
	/** Called with each fallback a read returns, to log it. A throw is ignored. */
	readonly onFallback?: FeatureFlagsOnFallback | null;
	/** How long `ready` waits for LaunchDarkly before it settles `timeout`. Default 2000. A value that is not a whole number of milliseconds from 1 up throws a `TypeError`. */
	readonly readyTimeoutMs?: number | null;
	/** Extra options for LaunchDarkly's browser SDK. `streaming` is always on: live updates need it. */
	readonly vendor?: FeatureFlagsBrowserLaunchDarklyVendorOptions | null;
};

/** The LaunchDarkly provider, with streaming forced on so its change events reach the flags. */
export const featureFlagsBrowserLaunchDarklyProviderCreate = ({
	clientSideId,
	vendor,
}: {
	clientSideId: string;
	vendor?: FeatureFlagsBrowserLaunchDarklyVendorOptions | null;
}): LaunchDarklyClientProvider =>
	new LaunchDarklyClientProvider(clientSideId, { ...vendor, streaming: true });

/**
 * Opens the browser's flags on LaunchDarkly with live updates. It never throws: until `ready`
 * settles `connected`, and whenever LaunchDarkly cannot answer, reads return each flag's declared
 * fallback. Each client has its own OpenFeature domain, so clients do not share a context.
 */
export const featureFlagsBrowserLaunchDarklyCreate = <
	const D extends FeatureFlagDefinitions,
	const K extends FeatureFlagKinds = Record<never, never>,
>({
	clientSideId,
	context,
	flags,
	onFallback,
	readyTimeoutMs,
	vendor,
}: FeatureFlagsBrowserLaunchDarklyOptions<D, K>): FeatureFlagsClient<D, K> => {
	featureFlagsOptionsStringRequire({
		factory: "featureFlagsBrowserLaunchDarklyCreate",
		name: "clientSideId",
		value: clientSideId,
	});
	const timeoutMs = featureFlagsOptionsTimeoutMsResolve({
		factory: "featureFlagsBrowserLaunchDarklyCreate",
		readyTimeoutMs,
	});
	return featureFlagsClientCreate<D, K>({
		flags,
		onFallback: onFallback ?? null,
		source: featureFlagsBrowserLaunchDarklySourceCreate({
			context: featureFlagsContextFreeze(context),
			domain: featureFlagsOptionsDomainCreate(),
			provider: featureFlagsBrowserLaunchDarklyProviderCreate({
				clientSideId,
				vendor: vendor ?? null,
			}),
			readyTimeoutMs: timeoutMs,
		}),
	});
};
