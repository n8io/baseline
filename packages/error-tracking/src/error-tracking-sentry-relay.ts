import type { Logger } from "@n8io/baseline-logger";
import {
	createEnvelope,
	type Event,
	type EventEnvelope,
	type EventItem,
	getEnvelopeEndpointWithUrlEncodedAuth,
	makeDsn,
	parseEnvelope,
	SDK_VERSION,
	serializeEnvelope,
	uuid4,
} from "@sentry/core";
import { errorTrackingBrowserEventCreate } from "./error-tracking-browser-event.ts";
import { errorTrackingBrowserLogFields } from "./error-tracking-browser-log-fields.ts";
import { errorTrackingLoggerDefault as logger } from "./error-tracking-logger-default.ts";
import { errorTrackingSend } from "./error-tracking-send.ts";

/** What `errorTrackingSentryRelayCreate` takes. */
export type ErrorTrackingSentryRelayOptions = {
	/** The Sentry project's DSN. The browser never sees it. Without one, reports are only logged. */
	dsn?: string | null;
	/** Which deployment reported it: `production`, `development`. */
	environment: string;
	/** Where it logs each report and warns: anything with a `warn` method, such as the Package logger. Default the Package logger. */
	logger?: Pick<Logger, "warn"> | null;
};

/** Answers one report a page posted. Never throws. */
export type ErrorTrackingSentryRelay = (request: Request) => Promise<Response>;

// Not an address: Sentry must not store the relay's own as if it were the person's.
const sdk: NonNullable<Event["sdk"]> = {
	name: "sentry.javascript.browser",
	settings: { infer_ip: "never" },
	version: SDK_VERSION,
};

// The event in an envelope, or undefined when the text is no envelope or holds none.
const eventRead = (body: string): unknown => {
	try {
		const [, items] = parseEnvelope(body);
		return items.find(([header]) => header.type === "event")?.[1];
	} catch {
		// Not JSON lines: a stranger's post, answered 400.
		return undefined;
	}
};

const headersPresent = (
	headers: Readonly<Record<string, string | null | undefined>> = {},
): Headers => {
	const present = new Headers();
	for (const [name, value] of Object.entries(headers)) {
		if (value) present.set(name, value);
	}
	return present;
};

const endpointGet = (dsn: string): string => {
	const parts = makeDsn(dsn);
	if (parts === undefined) {
		throw new TypeError(
			"errorTrackingSentryRelayCreate: dsn is not a Sentry DSN",
		);
	}
	return getEnvelopeEndpointWithUrlEncodedAuth(parts);
};

/**
 * Logs the reports of `errorTrackingSentryBrowserCreate`, so any log platform has them, and with a `dsn`
 * hands them to Sentry from your own origin, which an ad blocker does not block. Each is built anew with
 * only what an Error report carries, so it never holds a message, a query or the person's IP address. Mount it on a rate-limited POST route: anyone can call it.
 * Throws a `TypeError` on a `dsn` that is not a Sentry DSN.
 */
export const errorTrackingSentryRelayCreate = ({
	dsn,
	environment,
	logger: loggerGiven,
}: ErrorTrackingSentryRelayOptions): ErrorTrackingSentryRelay => {
	const out = loggerGiven ?? logger();
	const url = dsn ? endpointGet(dsn) : null;
	return async (request) => {
		const event = errorTrackingBrowserEventCreate({
			event: eventRead(await request.text()),
			userAgent: request.headers.get("user-agent"),
		});
		if (event === undefined) return new Response(null, { status: 400 });
		// No `err` field: that would send the logger's own report of it to Sentry too.
		out.warn(
			errorTrackingBrowserLogFields(event),
			"Error in a page; the page may be broken for that person",
		);
		if (url === null) return new Response(null, { status: 200 });
		const id = event.event_id ?? uuid4();
		const item: EventItem = [
			{ type: "event" },
			{ ...event, environment, event_id: id, sdk },
		];
		const envelope = createEnvelope<EventEnvelope>(
			{ event_id: id, sent_at: new Date().toISOString() },
			[item],
		);
		try {
			const { headers, statusCode } = await errorTrackingSend({
				body: serializeEnvelope(envelope),
				logger: out,
				url,
			});
			// The rate-limit headers tell the page's own client when to stop sending.
			return new Response(null, {
				headers: headersPresent(headers),
				status: statusCode ?? 502,
			});
		} catch (err) {
			out.warn(
				{ err },
				"Sentry could not be reached; the page's error report is dropped",
			);
			return new Response(null, { status: 502 });
		}
	};
};
