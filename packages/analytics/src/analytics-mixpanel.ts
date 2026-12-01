import {
	sharedBreakerCreate,
	sharedVendorKeyRefused,
	sharedWarnThrottle,
} from "@n8io/baseline-shared";
import type { Analytics } from "./analytics.ts";
import { analyticsLoggerDefault as logger } from "./analytics-logger-default.ts";

const trackHost = "api.mixpanel.com";
// Bounds each send, so close() never waits longer than this.
const sendTimeoutMs = 5000;
// Mixpanel's /track takes up to 50 events per request.
const batchSize = 50;
const flushIntervalMsDefault = 1000;
// Beyond this many requests open, a batch is dropped instead of piling up sockets.
const inFlightMax = 4;
const dropWarnIntervalMs = 10_000;

/**
 * Mixpanel's own settings, named as the `mixpanel` SDK's init config names them. Outside this
 * Package's contract: moving off Mixpanel deletes it. Any other key throws. Not exported from the
 * Package: write the object inline in `src/analytics-open.ts`, where `analyticsMixpanelCreate` takes it.
 */
type AnalyticsMixpanelVendorOptions = {
	/** The ingestion host, for data residency: `api-eu.mixpanel.com` or `api-in.mixpanel.com`. */
	host?: string | null;
};

const vendorKeys = ["host"] as const;

/** What `analyticsMixpanelCreate` takes. */
export type AnalyticsMixpanelOptions = {
	/** How long an event may wait for its batch to fill, in ms. Defaults to 1000. */
	flushIntervalMs?: number | null;
	/** The clock, in ms, for the drop warning's throttle. Defaults to `Date.now`; a test passes its own. */
	now?: (() => number) | null;
	/** The Mixpanel project token. */
	token: string;
	/** Settings only Mixpanel has: `host`. Any other key throws, since it would do nothing. */
	vendor?: AnalyticsMixpanelVendorOptions | null;
};

// Plain fetch, not the `mixpanel` SDK: 0.19.1 to 0.24.0 throw on init when HTTPS_PROXY is set
// (https://github.com/mixpanel/mixpanel-node/issues/252). This file is the only one that knows
// how events reach Mixpanel; README.md "Moving to the mixpanel SDK" says how to swap it.

/**
 * Sends events to Mixpanel's /track in batches of up to 50, flushed every second or when full,
 * with geolocation off and a 5 s timeout per request. At most 4 requests are open: a batch that
 * finds them taken is dropped and counted. A breaker skips sends while Mixpanel keeps failing.
 * Drops are logged as one throttled warn that carries the count. Throws a `TypeError` on an empty `token`, a `vendor` key other than `host`, or
 * a `vendor.host` that is not a bare host name.
 */
export const analyticsMixpanelCreate = ({
	flushIntervalMs,
	now,
	token,
	vendor,
}: AnalyticsMixpanelOptions): Analytics => {
	if (token === "") {
		throw new TypeError("analyticsMixpanelCreate: token must not be empty");
	}
	const refused = sharedVendorKeyRefused({ allowed: vendorKeys, vendor });
	if (refused !== undefined) {
		throw new TypeError(
			`analyticsMixpanelCreate: vendor.${refused} is not allowed: only ${vendorKeys.join(", ")} reaches Mixpanel`,
		);
	}
	const host = vendor?.host ?? trackHost;
	// A host with a scheme, a path or nothing in it would send the token somewhere else.
	if (
		!URL.canParse(`https://${host}`) ||
		new URL(`https://${host}`).host !== host
	) {
		throw new TypeError(
			`analyticsMixpanelCreate: vendor.host must be a bare host name such as api-eu.mixpanel.com, found ${JSON.stringify(host)}`,
		);
	}
	// ip=0: the server's IP is not the Actor's, so Mixpanel must not geolocate it. strict=1: a
	// malformed event answers 400 instead of being dropped silently.
	const trackUrl = `https://${host}/track?ip=0&strict=1`;
	const breaker = sharedBreakerCreate();
	const warnThrottled = sharedWarnThrottle({
		intervalMs: dropWarnIntervalMs,
		now: now ?? Date.now,
	});
	const sending = new Set<Promise<void>>();
	let buffer: unknown[] = [];
	let timer: NodeJS.Timeout | undefined;
	let dropped = 0;

	const drop = (count: number, err?: unknown) => {
		dropped += count;
		warnThrottled(() => {
			logger().warn(
				{ dropped, ...(err === undefined ? {} : { err }) },
				"Dropped analytics events",
			);
			dropped = 0;
		});
	};

	const post = async (events: unknown[]) => {
		const response = await fetch(trackUrl, {
			body: JSON.stringify(events),
			headers: { "content-type": "application/json" },
			method: "POST",
			signal: AbortSignal.timeout(sendTimeoutMs),
		});
		await response.body?.cancel();
		if (!response.ok) {
			throw Object.assign(new Error(`Mixpanel answered ${response.status}`), {
				status: response.status,
			});
		}
	};

	// A 4xx other than 429 says our events are bad, not that Mixpanel is down: it must not open the breaker.
	const postGuarded = async (events: unknown[]) => {
		let refused: unknown;
		await breaker.run(async () => {
			try {
				await post(events);
			} catch (error) {
				const { status } = error as { status?: number };
				if (status === undefined || status === 429 || status >= 500) {
					throw error;
				}
				refused = error;
			}
		});
		if (refused !== undefined) throw refused;
	};

	const flush = () => {
		clearTimeout(timer);
		timer = undefined;
		const events = buffer;
		buffer = [];
		if (events.length === 0) return;
		if (sending.size >= inFlightMax) {
			drop(events.length);
			return;
		}
		const sent = postGuarded(events)
			.catch((error: unknown) => {
				drop(events.length, error);
			})
			.finally(() => sending.delete(sent));
		sending.add(sent);
	};

	const close = async (): Promise<void> => {
		// Wait for a free request instead of dropping what shutdown still holds.
		while (buffer.length > 0 && sending.size >= inFlightMax) {
			await Promise.race(sending);
		}
		flush();
		await Promise.all(sending);
		if (dropped > 0) {
			logger().warn({ dropped }, "Dropped analytics events");
			dropped = 0;
		}
	};
	return {
		close,
		[Symbol.asyncDispose]: close,
		track: ({ actorId, name, properties }) => {
			buffer.push({
				event: name,
				properties: { ...properties, distinct_id: actorId, token },
			});
			if (buffer.length >= batchSize) {
				flush();
			} else if (timer === undefined) {
				timer = setTimeout(flush, flushIntervalMs ?? flushIntervalMsDefault);
				timer.unref();
			}
		},
	};
};
