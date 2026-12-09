import { sharedVendorKeyRefused } from "@n8io/baseline-shared";
import type { Analytics } from "./analytics.ts";
import {
	analyticsOpenpanelApiUrlDefault,
	analyticsOpenpanelApiUrlParse,
} from "./analytics-openpanel-api-url.ts";
import { analyticsSendQueueCreate } from "./analytics-send-queue.ts";

// Bounds each send, so close() never waits longer than this.
const sendTimeoutMs = 5000;

/**
 * OpenPanel's own settings. Outside this Package's contract: moving off OpenPanel deletes it. Any
 * other key throws. Not exported from the Package: write the object inline in the Project's
 * wiring file, where `analyticsOpenpanelCreate` takes it.
 */
type AnalyticsOpenpanelVendorOptions = {
	/** The API URL of a self-hosted OpenPanel, such as `https://analytics.example.com/api`. Defaults to OpenPanel cloud. */
	apiUrl?: string | null;
};

const vendorKeys = ["apiUrl"] as const;

/** What `analyticsOpenpanelCreate` takes. */
export type AnalyticsOpenpanelOptions = {
	/** The OpenPanel client ID. */
	clientId: string;
	/** The OpenPanel client secret. Present means server mode; leave it out in a browser, where it would be public. */
	clientSecret?: string | null;
	/** The clock, in ms, for the drop warning's throttle. Defaults to `Date.now`; a test passes its own. */
	now?: (() => number) | null;
	/** Settings only OpenPanel has: `apiUrl`. Any other key throws, since it would do nothing. */
	vendor?: AnalyticsOpenpanelVendorOptions | null;
};

/**
 * Sends each event to OpenPanel's /track as its own request (the API takes one event per request),
 * with a 5 s timeout, at most 4 requests open and up to 1000 waiting; the rest are dropped and
 * counted (see `analyticsSendQueueCreate`). With `clientSecret` it runs in server mode; without
 * one, in browser mode: the client ID alone, which OpenPanel accepts only from an Origin in the
 * project's Allowed domains, and `keepalive` so a send survives a page unload. It runs in Node and
 * in browsers. Throws a `TypeError` on an empty `clientId` or `clientSecret`, a `vendor` key other
 * than `apiUrl`, or a `vendor.apiUrl` that is not a plain https URL.
 */
export const analyticsOpenpanelCreate = ({
	clientId,
	clientSecret,
	now,
	vendor,
}: AnalyticsOpenpanelOptions): Analytics => {
	if (clientId === "") {
		throw new TypeError("analyticsOpenpanelCreate: clientId must not be empty");
	}
	if (clientSecret === "") {
		throw new TypeError(
			"analyticsOpenpanelCreate: clientSecret must not be empty: leave it out for browser mode",
		);
	}
	const refused = sharedVendorKeyRefused({ allowed: vendorKeys, vendor });
	if (refused !== undefined) {
		throw new TypeError(
			`analyticsOpenpanelCreate: vendor.${refused} is not allowed: only ${vendorKeys.join(", ")} reaches OpenPanel`,
		);
	}
	const trackUrl = new URL(
		"track",
		analyticsOpenpanelApiUrlParse(
			vendor?.apiUrl ?? analyticsOpenpanelApiUrlDefault,
		),
	);
	const server = clientSecret != null;
	const headers: Record<string, string> = {
		"content-type": "application/json",
		"openpanel-client-id": clientId,
		...(server ? { "openpanel-client-secret": clientSecret } : {}),
	};
	const queue = analyticsSendQueueCreate({ now: now ?? null });

	const post = async (body: string) => {
		const response = await fetch(trackUrl, {
			body,
			headers,
			keepalive: !server,
			method: "POST",
			signal: AbortSignal.timeout(sendTimeoutMs),
		});
		await response.body?.cancel();
		if (!response.ok) {
			throw Object.assign(new Error(`OpenPanel answered ${response.status}`), {
				status: response.status,
			});
		}
	};

	const close = queue.drain;
	return {
		close,
		[Symbol.asyncDispose]: close,
		track: ({ actorId, name, properties }) => {
			const body = JSON.stringify({
				payload: {
					name,
					profileId: actorId,
					properties: properties ?? undefined,
				},
				type: "track",
			});
			queue.enqueue(() => post(body));
		},
	};
};
