// The subpath creates no logger: the preload must not load pino before the SDK starts.
import { loggerErrSerialize } from "@n8io/baseline-logger/err-serialize";
import { type Attributes, SpanStatusCode } from "@opentelemetry/api";
import type { LogRecordProcessor } from "@opentelemetry/sdk-logs";
import type { Span, SpanProcessor } from "@opentelemetry/sdk-trace";

// Export-time cleanup: nothing that can hold input text leaves
// the process. Both processors run first, before the exporting processors.

const queryValue = "REDACTED";

/** Replaces every value and keeps every key: "a=1&b" becomes "a=REDACTED&b". */
export const telemetryCleanupQueryRedact = (query: string): string =>
	query
		.split("&")
		.map((pair) => {
			const at = pair.indexOf("=");
			return at === -1 ? pair : `${pair.slice(0, at)}=${queryValue}`;
		})
		.join("&");

const urlFullRedact = (url: string): string => {
	const start = url.indexOf("?");
	if (start === -1) {
		return url;
	}
	const hash = url.indexOf("#", start);
	const end = hash === -1 ? url.length : hash;
	return `${url.slice(0, start + 1)}${telemetryCleanupQueryRedact(url.slice(start + 1, end))}${url.slice(end)}`;
};

// Keeps only the stack frames, cut the same way the logger cuts them, so a
// message spanning several lines cannot leave a line behind.
const stackFramesOnly = (stack: string, message: unknown): string => {
	const error = new Error(typeof message === "string" ? message : "");
	error.stack = stack;
	return loggerErrSerialize(error).stack ?? "";
};

// exception.* attributes keep type and stack frames; the message is dropped.
const exceptionClean = (attributes: Attributes): void => {
	const stack = attributes["exception.stacktrace"];
	if (typeof stack === "string") {
		// mutates: OpenTelemetry exports the attributes object it handed us
		attributes["exception.stacktrace"] = stackFramesOnly(
			stack,
			attributes["exception.message"],
		);
	}
	// mutates: OpenTelemetry exports the attributes object it handed us
	delete attributes["exception.message"];
};

const statusClean = (span: Span): void => {
	const { attributes, status } = span;
	if (status.code === SpanStatusCode.ERROR && status.message !== undefined) {
		const type = attributes["error.type"];
		span.setStatus({
			code: SpanStatusCode.ERROR,
			message: typeof type === "string" ? type : "Error",
		});
	}
};

const urlClean = (span: Span): void => {
	const { attributes } = span;
	const query = attributes["url.query"];
	if (typeof query === "string") {
		span.setAttribute("url.query", telemetryCleanupQueryRedact(query));
	}
	const full = attributes["url.full"];
	if (typeof full === "string") {
		span.setAttribute("url.full", urlFullRedact(full));
	}
};

/** Drops what can hold input text from a span before it is exported. Runs first. */
export const telemetryCleanupSpanProcessorCreate = (): SpanProcessor => ({
	forceFlush: () => Promise.resolve(),
	onEnd: () => undefined,
	// onEnding runs before the span is read-only, so it can still be changed.
	onEnding(span) {
		statusClean(span);
		urlClean(span);
		for (const event of span.events) {
			if (event.name === "exception" && event.attributes !== undefined) {
				exceptionClean(event.attributes);
			}
		}
	},
	onStart: () => undefined,
	shutdown: () => Promise.resolve(),
});

/** Drops what can hold input text from a log record before it is exported. Runs first. */
export const telemetryCleanupLogRecordProcessorCreate =
	(): LogRecordProcessor => ({
		forceFlush: () => Promise.resolve(),
		onEmit(record) {
			const { attributes } = record;
			const message = attributes["exception.message"];
			if (message !== undefined && record.body === message) {
				const type = attributes["exception.type"];
				record.setBody(typeof type === "string" ? type : "Error");
			}
			exceptionClean(attributes);
		},
		shutdown: () => Promise.resolve(),
	});
