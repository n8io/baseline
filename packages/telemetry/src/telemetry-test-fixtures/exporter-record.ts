type ExportCallback = (result: { code: number; error?: Error }) => void;

export type ExporterRecord = {
	events: string[];
	exporter: {
		export: (items: unknown[], done: ExportCallback) => void;
		forceFlush: () => Promise<undefined>;
		shutdown: () => Promise<void>;
	};
};

export type ResourcePending = {
	resolve: () => void;
	resource: {
		asyncAttributesPending: boolean;
		attributes: Record<string, never>;
		waitForAsyncAttributes: () => Promise<void>;
	};
};

// An exporter that records what happened to it, in order, and answers every export with `code`.
export const exporterRecord = (code = 0): ExporterRecord => {
	const events: string[] = [];
	return {
		events,
		exporter: {
			export: (_items, done) => {
				events.push("export");
				done(code === 0 ? { code } : { code, error: new Error("refused") });
			},
			forceFlush: async () => undefined,
			shutdown: async () => {
				events.push("shutdown");
			},
		},
	};
};

// A resource whose async attributes resolve only when the test says so, as on the SDK's first start.
export const resourcePending = (): ResourcePending => {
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
