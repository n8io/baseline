const vendorKeys = ["dist", "release", "sampleRate"] as const;

/** The vendor option keys that reach the error tracker. */
export const errorTrackingVendorKeys: readonly string[] = vendorKeys;
