import {
	type Breadcrumb,
	type BreadcrumbHint,
	BrowserClient,
	breadcrumbsIntegration,
	dedupeIntegration,
	defaultStackParser,
	getCurrentScope,
	globalHandlersIntegration,
	httpContextIntegration,
	linkedErrorsIntegration,
	makeFetchTransport,
} from "@sentry/browser";
import type { ErrorTracking } from "./error-tracking.ts";
import { errorTrackingBrowserElementPath } from "./error-tracking-browser-element-path.ts";

type ErrorTrackingSentryBrowserVendorOptions = { release?: string | null };

/** What `errorTrackingSentryBrowserCreate` takes. */
export type ErrorTrackingSentryBrowserOptions = {
	/** The path on this page's own origin that `errorTrackingSentryRelayCreate` answers. */
	path: string;
	/** Settings only the error tracker has: `release`, the deploy each report names. */
	vendor?: ErrorTrackingSentryBrowserVendorOptions | null;
};

// Bounds close(), so a page that is going away never waits on it.
const closeTimeoutMs = 2000;

// The SDK sends nothing without a DSN. The relay alone knows the real one, so this one leads nowhere.
const dsnPlaceholder = "https://public@relay.invalid/1";

// A click names its element by tag and id. Sentry's own text also holds labels and titles.
const breadcrumbClean = (
	breadcrumb: Breadcrumb,
	hint?: BreadcrumbHint,
): Breadcrumb | null => {
	if (breadcrumb.category !== "ui.click") return breadcrumb;
	const target: unknown = hint?.["event"]?.target;
	return target instanceof Element
		? { ...breadcrumb, message: errorTrackingBrowserElementPath(target) }
		: null;
};

/**
 * Reports a page's errors, thrown or unhandled, with the last clicks, page changes and requests before
 * each. Posts them to `path` on the page's own origin, where `errorTrackingSentryRelayCreate` takes out
 * what may be private and sends them on. Errors only: no tracing, sessions or screen recordings.
 * Throws a TypeError for any `vendor` key but `release`.
 */
export const errorTrackingSentryBrowserCreate = ({
	path,
	vendor,
}: ErrorTrackingSentryBrowserOptions): ErrorTracking => {
	// Inline, not the shared helper: importing it would split a chunk the page loads on every request.
	const refused = Object.keys(vendor ?? {}).find((key) => key !== "release");
	if (refused !== undefined) {
		throw new TypeError(
			`errorTrackingSentryBrowserCreate: vendor.${refused} is not allowed: only release reaches Sentry`,
		);
	}
	// Taken before the integrations wrap it, so a report's own request is never a breadcrumb.
	const fetchOwn = globalThis.fetch.bind(globalThis);
	const client = new BrowserClient({
		beforeBreadcrumb: breadcrumbClean,
		dataCollection: { userInfo: false },
		dsn: dsnPlaceholder,
		...(vendor?.release ? { release: vendor.release } : {}),
		integrations: [
			breadcrumbsIntegration({ sentry: false }),
			dedupeIntegration(),
			globalHandlersIntegration(),
			httpContextIntegration(),
			linkedErrorsIntegration(),
		],
		sendClientReports: false,
		stackParser: defaultStackParser,
		transport: (options) => makeFetchTransport(options, fetchOwn),
		tunnel: path,
	});
	const scope = getCurrentScope();
	scope.setClient(client);
	client.init();
	const close = async (): Promise<void> => {
		await client.close(closeTimeoutMs);
	};
	return {
		close,
		[Symbol.asyncDispose]: close,
		report: (error) => {
			scope.captureException(error);
		},
	};
};
