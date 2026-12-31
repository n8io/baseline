// The browser's error tracking: the one place the browser picks Sentry. Its reports go to the Server's
// own route, which error-tracking-open.ts opens. `pnpm piece-remove error-tracking` deletes this file.
import type { ErrorTracking } from "@n8io/baseline-error-tracking";

// Imported only here, once the page is known to report, so a page that does not never loads it.
export const errorTrackingBrowserOpen = async ({
	path,
}: {
	path: string;
}): Promise<ErrorTracking> => {
	const { errorTrackingSentryBrowserCreate } = await import(
		"@n8io/baseline-error-tracking/sentry-browser"
	);
	// The build writes it in (vite.config.ts); empty when it was given none.
	const release = import.meta.env.APP_RELEASE;
	return errorTrackingSentryBrowserCreate({
		path,
		vendor: release ? { release } : null,
	});
};
