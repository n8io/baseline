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
	type FeatureFlagsServerLaunchDarklyOptions,
	featureFlagsServerLaunchDarklyCreate,
} from "@n8io/baseline-feature-flags-server";
import {
	type FeatureFlagsServerFliptOptions,
	featureFlagsServerFliptCreate,
} from "@n8io/baseline-feature-flags-server/flipt";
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

// What the browser opens its client with, public by design: Flipt's same-origin route and the
// environment and namespace to read, or LaunchDarkly's client-side ID. Null when there is none, and
// the browser then reads every flag as its fallback. feature-flags-browser-open.ts reads the keys.
export const featureFlagsOpenClientSettingsGet = ({
	env,
}: {
	env: FeatureFlagsEnv;
}): Record<string, string> | null => {
	if (env.FLIPT_URL) {
		return {
			environment: env.FLIPT_ENVIRONMENT || "default",
			namespace: env.FLIPT_NAMESPACE || "default",
			url: featureFlagsProxyPath,
		};
	}
	return env.LAUNCHDARKLY_CLIENT_SIDE_ID
		? { clientSideId: env.LAUNCHDARKLY_CLIENT_SIDE_ID }
		: null;
};

// The origins the browser's client reaches besides the Server's own, for the CSP's `connect-src`.
// Flipt has none: the browser only talks to the proxy route, on the page's own origin.
export const featureFlagsOpenOriginsGet = ({
	env,
}: {
	env: FeatureFlagsEnv;
}): readonly string[] => {
	if (env.FLIPT_URL) {
		return featureFlagsBrowserFliptOrigins({ url: featureFlagsProxyPath });
	}
	return env.LAUNCHDARKLY_CLIENT_SIDE_ID
		? featureFlagsBrowserLaunchDarklyOrigins()
		: [];
};

// The sources the CSP's `script-src` adds for the browser's client: Flipt's compiles WebAssembly, which
// the policy refuses without `'wasm-unsafe-eval'`, and it fails without a word. LaunchDarkly's needs none.
export const featureFlagsOpenScriptSrcGet = ({
	env,
}: {
	env: FeatureFlagsEnv;
}): readonly string[] => (env.FLIPT_URL ? ["'wasm-unsafe-eval'"] : []);

// What the Server forwards from the browser to the flag service, null when the service needs no
// route: Flipt's client API (the snapshot and the stream) on its private address, with the read-only token added.
export const featureFlagsOpenProxyGet = ({
	env,
}: {
	env: FeatureFlagsEnv;
}): {
	allowed: readonly string[];
	path: string;
	token: string | null;
	upstream: string;
} | null =>
	env.FLIPT_URL
		? {
				// The stream is under client/v2; the browser client's first snapshot is under internal/v1.
				allowed: ["/client/v2/", "/internal/v1/evaluation/snapshot/"],
				path: featureFlagsProxyPath,
				token: env.FLIPT_BROWSER_TOKEN || null,
				upstream: env.FLIPT_URL,
			}
		: null;
