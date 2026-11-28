import type { Logger } from "./logger.ts";

/** One recorded logger call: the fields or message, then the message when fields came first. */
export type LoggerTestCall = [fields: unknown, message?: string];

/** What `loggerTestRecord` takes. */
export type LoggerTestRecordOptions = {
	/** The logger to record, such as a Package's default. Its own method is swapped in place. */
	logger: Logger;
	/** The one level to record. */
	method: "debug" | "error" | "fatal" | "info" | "warn";
	/** Still log each call after recording it, so the logger's error listeners hear it. Defaults to false. */
	callThrough?: boolean | null;
};

/** What `loggerTestRecord` returns: the calls so far, and a dispose that puts the method back. */
export type LoggerTestRecord = {
	readonly calls: readonly LoggerTestCall[];
	[Symbol.dispose]: () => void;
};

/**
 * Swaps one method of `logger` for a recorder, so a test can assert what was logged and keep the
 * output quiet, or with `callThrough` still log. Declare it with `using`: the real method returns
 * when the block ends.
 */
export const loggerTestRecord = ({
	callThrough,
	logger,
	method,
}: LoggerTestRecordOptions): LoggerTestRecord => {
	const calls: LoggerTestCall[] = [];
	const original = logger[method];
	// mutates: the swap on the caller's logger is the helper's whole job
	logger[method] = ((...args: LoggerTestCall) => {
		calls.push(args);
		if (callThrough) {
			(original as (...rest: LoggerTestCall) => void)(...args);
		}
	}) as Logger[typeof method];
	return {
		calls,
		[Symbol.dispose]: () => {
			// mutates: puts the caller's real method back when the block ends
			logger[method] = original;
		},
	};
};
