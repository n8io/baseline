import { sharedVendorKeyRefused } from "@n8io/baseline-shared";
import { errorTrackingVendorKeys } from "./error-tracking-vendor-keys.ts";

/** The first key of `vendor` that is not allowed, or undefined when all are. */
export const errorTrackingVendorKeyRefused = (
	vendor: object | null | undefined,
): string | undefined =>
	sharedVendorKeyRefused({ allowed: errorTrackingVendorKeys, vendor });
