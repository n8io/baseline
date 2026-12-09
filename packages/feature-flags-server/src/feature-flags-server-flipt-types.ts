import type { ClientOptions } from "@flipt-io/flipt-client-js/node";
import type {
	FeatureFlagDefinitions,
	FeatureFlagKinds,
	FeatureFlagsOnFallback,
} from "@n8io/baseline-feature-flags";

/**
 * Flipt's own client options, named as its client names them, without the ones this Package
 * sets or that would do nothing: `url`, `environment`, `namespace`, `authentication`,
 * `fetchMode` (always streaming) and `updateInterval` (a polling setting). Outside this
 * Package's contract: moving off Flipt deletes it. Examples: `reference`, `logger`,
 * `errorStrategy`. Not exported from the Package: write the object inline in `src/feature-flags-open.ts`,
 * where `featureFlagsServerFliptCreate` takes it.
 */
type FeatureFlagsServerFliptVendorOptions = Omit<
	ClientOptions,
	| "authentication"
	| "environment"
	| "fetchMode"
	| "namespace"
	| "updateInterval"
	| "url"
>;

/** What `featureFlagsServerFliptCreate` takes. */
export type FeatureFlagsServerFliptOptions<
	D extends FeatureFlagDefinitions,
	K extends FeatureFlagKinds,
> = {
	/** Flipt's static client token, sent as a bearer token. Leave it out when Flipt needs none. A blank one throws a `TypeError`. */
	readonly clientToken?: string | null;
	/** The kind whose `id` is Flipt's entity id, which percentage rollouts bucket by. Default `actor`. A context without it has the entity id `"anonymous"`, so a flag without targeting still evaluates. */
	readonly entityKind?: string | null;
	/** Flipt v2's environment. Default `default`. */
	readonly environment?: string | null;
	readonly flags: D;
	/** The kinds a context can hold. A Flipt constraint names each attribute `<kind>.<attribute>`. */
	readonly kinds?: K | null;
	/** Flipt's namespace. Default `default`. */
	readonly namespace?: string | null;
	/** Receives each fallback a read returns. Defaults to logging it as a warning. */
	readonly onFallback?: FeatureFlagsOnFallback | null;
	/** How long `ready` waits for Flipt before it settles `timeout`. Default 2000. A value that is not a whole number of milliseconds from 1 up throws a `TypeError`. */
	readonly readyTimeoutMs?: number | null;
	/** How long to wait before trying again when Flipt did not answer at start or between tries. Default 5000. Same rule as `readyTimeoutMs`. */
	readonly retryMs?: number | null;
	/** Flipt's URL, such as `http://flipt:8080`. An empty one throws a `TypeError`. */
	readonly url: string;
	/** Settings only Flipt has, passed to its client. A key this Package sets itself throws a `TypeError`. */
	readonly vendor?: FeatureFlagsServerFliptVendorOptions | null;
};
