import type { Event, StackFrame } from "@sentry/core";

const frameLine = ({ colno, filename, function: name, lineno }: StackFrame) =>
	`    at ${name ?? "<anonymous>"} (${filename ?? "<unknown>"}:${lineno ?? 0}:${colno ?? 0})`;

/**
 * A page's cleaned report as one log line's fields, under OpenTelemetry's names, so any log platform
 * reads it. The stack is the one a browser prints: the frame that threw comes first.
 */
export const errorTrackingBrowserLogFields = (
	event: Event,
): Record<string, string> => {
	// Sentry's order: the error that was caught comes last, after its causes.
	const { stacktrace, type = "Error" } = event.exception?.values?.at(-1) ?? {};
	const url = event.request?.url;
	const userAgent = event.request?.headers?.["User-Agent"];
	return {
		"exception.stacktrace": [
			type,
			...(stacktrace?.frames ?? []).toReversed().map(frameLine),
		].join("\n"),
		"exception.type": type,
		...(url && { [url.startsWith("/") ? "url.path" : "url.full"]: url }),
		...(userAgent && { "user_agent.original": userAgent }),
	};
};
