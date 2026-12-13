import type {
	FeatureFlagFallback,
	FeatureFlagsReadyStatus,
} from "@n8io/baseline-feature-flags";
import { expect } from "vitest";

/** The server flags as a test reads them: the test definitions' `itemLimit`, for one context. */
type FeatureFlagsServerTestUnavailableFlags = {
	readonly close: () => Promise<void>;
	readonly context: (context: { readonly actor: { readonly id: string } }) => {
		readonly get: (flag: "itemLimit") => Promise<number>;
	};
	readonly ready: Promise<FeatureFlagsReadyStatus>;
};

/**
 * Asserts a service that never connected: `ready` settles as `ready`, the read returns the
 * declared 10, the one fallback logged is a vendorError, and the flags then close.
 */
export const featureFlagsServerTestUnavailableExpect = async ({
	fallbacks,
	featureFlags,
	ready,
}: {
	readonly fallbacks: readonly FeatureFlagFallback[] | readonly unknown[];
	readonly featureFlags: FeatureFlagsServerTestUnavailableFlags;
	readonly ready: FeatureFlagsReadyStatus;
}): Promise<void> => {
	expect(await featureFlags.ready).toBe(ready);
	expect(
		await featureFlags.context({ actor: { id: "a1" } }).get("itemLimit"),
	).toBe(10);
	expect(fallbacks).toEqual([
		{ flag: "itemLimit", key: "item-limit", reason: "vendorError" },
	]);
	await featureFlags.close();
};
