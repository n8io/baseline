import type { ClientOptions } from "@flipt-io/flipt-client-js/browser";
import type {
	FeatureFlagContext,
	FeatureFlagDefinitions,
	FeatureFlagKinds,
	FeatureFlagsOnFallback,
} from "@n8io/baseline-feature-flags";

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
	/** The kind whose `id` is Flipt's entity id, which percentage rollouts bucket by. Default `actor`. A context without it has the entity id `"anonymous"`, so a flag without targeting still evaluates. */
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
