/**
 * Sends Error reports: an unexpected error, with its class name, stack frames, cause chain and
 * trace id, to error tracking for triage. Never the error's own message, which can hold input text.
 * Vendor-neutral: each adapter maps a report to its own API.
 */
export type ErrorTracking = {
	/**
	 * Returns at once and never throws: a report that cannot be sent is dropped. `message` says what
	 * failed, in fixed text with no input in it: the message the error was logged with.
	 */
	report(error: unknown, message?: string | null): void;
	/** Waits, for a bounded time, for the reports in flight, then stops sending. */
	close(): Promise<void>;
	/** Calls close(), so `await using` closes it when its block ends. */
	[Symbol.asyncDispose](): Promise<void>;
};
