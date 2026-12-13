import type {
	FeatureFlagFallback,
	FeatureFlagsReadyStatus,
} from "@n8io/baseline-feature-flags";
import { expect } from "vitest";

/** The browser client as a test reads it: the test definitions' `itemLimit`. */
type FeatureFlagsBrowserTestUnavailableClient = {
	readonly close: () => Promise<void>;
	readonly flags: { readonly get: (flag: "itemLimit") => number };
	readonly ready: Promise<FeatureFlagsReadyStatus>;
};

/**
 * Asserts a service that never connected: `ready` settles as one of `ready`, the read returns the
 * declared 10, the one fallback logged is a vendorError, and the client then closes.
 */
export const featureFlagsBrowserTestUnavailableExpect = async ({
	client,
	fallbacks,
	ready,
}: {
	readonly client: FeatureFlagsBrowserTestUnavailableClient;
	readonly fallbacks: readonly FeatureFlagFallback[];
	readonly ready: readonly FeatureFlagsReadyStatus[];
}): Promise<void> => {
	expect(ready).toContain(await client.ready);
	expect(client.flags.get("itemLimit")).toBe(10);
	expect(fallbacks).toEqual([
		{ flag: "itemLimit", key: "item-limit", reason: "vendorError" },
	]);
	await client.close();
};
