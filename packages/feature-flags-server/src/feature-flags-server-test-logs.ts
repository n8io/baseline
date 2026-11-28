import { type LogRecord, logs } from "@opentelemetry/api";

export type FeatureFlagsServerTestLogs = {
	readonly clear: () => void;
	readonly records: readonly LogRecord[];
	readonly scopes: readonly string[];
};

// Installs a global logger provider that keeps every record, as the telemetry preload would export
// them, and the scope of every logger asked for. The provider in place before is dropped first, so
// a second test file in the same process (Stryker runs them all in one) records into its own lists.
export const featureFlagsServerTestLogsCapture =
	(): FeatureFlagsServerTestLogs => {
		const records: LogRecord[] = [];
		const scopes: string[] = [];
		logs.disable();
		logs.setGlobalLoggerProvider({
			getLogger: (scope: string) => {
				scopes.push(scope);
				return {
					emit: (record: LogRecord) => records.push(record),
					enabled: () => true,
				};
			},
		});
		return {
			clear: () => {
				records.length = 0;
				scopes.length = 0;
			},
			records,
			scopes,
		};
	};
