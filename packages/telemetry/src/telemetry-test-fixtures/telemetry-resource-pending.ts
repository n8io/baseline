export type ResourcePending = {
	resolve: () => void;
	resource: {
		asyncAttributesPending: boolean;
		attributes: Record<string, never>;
		waitForAsyncAttributes: () => Promise<void>;
	};
};

// A resource whose async attributes resolve only when the test says so, as on the SDK's first start.
export const telemetryResourcePending = (): ResourcePending => {
	const { promise, resolve } = Promise.withResolvers<void>();
	return {
		resolve,
		resource: {
			asyncAttributesPending: true,
			attributes: {},
			waitForAsyncAttributes: () => promise,
		},
	};
};
