type ExportCallback = (result: { code: number; error?: Error }) => void;

export type ExporterRecord = {
	events: readonly string[];
	exporter: {
		export: (items: readonly unknown[], done: ExportCallback) => void;
		forceFlush: () => Promise<undefined>;
		shutdown: () => Promise<void>;
	};
};

// An exporter that records what happened to it, in order, and answers every export with `code`.
export const telemetryExporterRecord = (code = 0): ExporterRecord => {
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
