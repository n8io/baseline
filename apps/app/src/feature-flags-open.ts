// Feature flags for an entry point, and the one place the Server picks the flag service: Flipt with
// FLIPT_URL, else LaunchDarkly with an SDK key, else every flag answers its declared fallback, so code
// never asks whether flags are on. The browser's pick is src/feature-flags-browser-open.ts. Moving to
// another service edits these two files and the variables in .env.schema.
// `pnpm piece-remove feature-flags` deletes this file.
import {
	type FeatureFlags,
	featureFlagsFallbackCreate,
} from "@n8io/baseline-feature-flags";
import {
	featureFlagsBrowserFliptOrigins,
	featureFlagsBrowserLaunchDarklyOrigins,
} from "@n8io/baseline-feature-flags-browser/origins";
import {
	type FeatureFlagsServerFliptOptions,
	featureFlagsServerFliptCreate,
} from "@n8io/baseline-feature-flags-server/flipt";
import {
	type FeatureFlagsServerLaunchDarklyOptions,
	featureFlagsServerLaunchDarklyCreate,
} from "@n8io/baseline-feature-flags-server/launch-darkly";
import { flagDefs, flagKinds } from "./flags.ts";
import { type ShutdownSteps, shutdownStepAdd } from "./shutdown-step-add.ts";

export type AppFeatureFlags = FeatureFlags<typeof flagDefs, typeof flagKinds>;

// The variables this file reads, which .env.schema describes. ENV fits.
export type FeatureFlagsEnv = Readonly<
	Partial<
		Record<
			| "FLIPT_BROWSER_TOKEN"
			| "FLIPT_ENVIRONMENT"
			| "FLIPT_NAMESPACE"
			| "FLIPT_TOKEN"
			| "FLIPT_URL"
			| "LAUNCHDARKLY_CLIENT_SIDE_ID"
			| "LAUNCHDARKLY_SDK_KEY",
			string | null
		>
	>
>;

// Where the browser reaches Flipt: a route on the Server's own origin that adds a token
// (feature-flags-proxy-routes.ts), so the browser holds none and Flipt stays private.
const featureFlagsProxyPath = "/flags";

// The steps it returns add one that closes the connection to the flag service. Boot never waits for
// it: until `ready` settles, every flag reads as its fallback.
export const featureFlagsOpen = ({
	env,
	steps,
	vendor,
}: {
	env: FeatureFlagsEnv;
	steps: ShutdownSteps;
	// The flag service's own client options, set here and nowhere else.
	vendor?: {
		flipt?: FeatureFlagsServerFliptOptions<
			typeof flagDefs,
			typeof flagKinds
		>["vendor"];
		launchDarkly?: FeatureFlagsServerLaunchDarklyOptions<
			typeof flagDefs,
			typeof flagKinds
		>["vendor"];
	} | null;
}): { featureFlags: AppFeatureFlags; steps: ShutdownSteps } => {
	const featureFlags = env.FLIPT_URL
		? featureFlagsServerFliptCreate({
				clientToken: env.FLIPT_TOKEN || null,
				environment: env.FLIPT_ENVIRONMENT || null,
				flags: flagDefs,
				kinds: flagKinds,
				namespace: env.FLIPT_NAMESPACE || null,
				url: env.FLIPT_URL,
				vendor: vendor?.flipt ?? null,
			})
		: env.LAUNCHDARKLY_SDK_KEY
			? featureFlagsServerLaunchDarklyCreate({
					flags: flagDefs,
					kinds: flagKinds,
					sdkKey: env.LAUNCHDARKLY_SDK_KEY,
					vendor: vendor?.launchDarkly ?? null,
				})
			: null;
	if (featureFlags === null) {
		return {
			featureFlags: featureFlagsFallbackCreate({
				flags: flagDefs,
				kinds: flagKinds,
			}),
			steps,
		};
	}
	return {
		featureFlags,
		steps: shutdownStepAdd({
			at: "last",
			group: "resources",
			step: { close: () => featureFlags.close(), name: "feature flags" },
			steps,
		}),
	};
};

// What the page, the CSP and the Server's `/flags` route need so the browser can read flags, all from
// the same variables as the server's pick above:
// - client: what the browser opens its client with, public by design: Flipt's same-origin route and the
//   environment and namespace to read, or LaunchDarkly's client-side ID. Null when there is none, and the
//   browser then reads every flag as its fallback. feature-flags-browser-open.ts reads the keys.
// - origins: the origins that client reaches besides the Server's own, for the CSP's `connect-src`. Flipt
//   has none: the browser only talks to the proxy route, on the page's own origin.
// - scriptSrc: the sources the CSP's `script-src` adds. Flipt's client compiles WebAssembly, which the
//   policy refuses without `'wasm-unsafe-eval'`, and it fails without a word. LaunchDarkly's needs none.
// - proxy: what the Server forwards from the browser to the flag service, null when it needs no route:
//   Flipt's client API on its private address, pinned to FLIPT_ENVIRONMENT and FLIPT_NAMESPACE, with the
//   read-only token added.
export const featureFlagsOpenSettingsGet = ({
	env,
}: {
	env: FeatureFlagsEnv;
}): {
	client: Record<string, string> | null;
	origins: readonly string[];
	proxy: {
		allowed: readonly string[];
		headers: Readonly<Record<string, string>>;
		path: string;
		token: string | null;
		upstream: string;
	} | null;
	scriptSrc: readonly string[];
} => {
	if (env.FLIPT_URL) {
		const environment = env.FLIPT_ENVIRONMENT || "default";
		const namespace = env.FLIPT_NAMESPACE || "default";
		return {
			client: { environment, namespace, url: featureFlagsProxyPath },
			origins: featureFlagsBrowserFliptOrigins({ url: featureFlagsProxyPath }),
			proxy: {
				// The stream is under client/v2; the browser client's first snapshot is under internal/v1.
				// Nothing outside this environment and namespace is reachable.
				allowed: [
					`/client/v2/environments/${encodeURIComponent(environment)}/namespaces/${encodeURIComponent(namespace)}`,
					`/internal/v1/evaluation/snapshot/namespace/${encodeURIComponent(namespace)}`,
				],
				// Pins the environment the snapshot is read from, whatever the browser asks.
				headers: { "x-flipt-environment": environment },
				path: featureFlagsProxyPath,
				token: env.FLIPT_BROWSER_TOKEN || null,
				upstream: env.FLIPT_URL,
			},
			scriptSrc: ["'wasm-unsafe-eval'"],
		};
	}
	return {
		client: env.LAUNCHDARKLY_CLIENT_SIDE_ID
			? { clientSideId: env.LAUNCHDARKLY_CLIENT_SIDE_ID }
			: null,
		origins: env.LAUNCHDARKLY_CLIENT_SIDE_ID
			? featureFlagsBrowserLaunchDarklyOrigins()
			: [],
		proxy: null,
		scriptSrc: [],
	};
};
