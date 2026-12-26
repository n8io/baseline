// Error reports for an entry point: with a DSN, every error the logger logs at error or fatal
// goes to Sentry, and so do the errors in people's browsers; without one, errors are only logged. The
// browser's side is src/error-tracking-browser-open.ts. `pnpm piece-remove error-tracking` deletes this file.
import {
	type ErrorTrackingSentryRelay,
	errorTrackingSentryCreate,
	errorTrackingSentryRelayCreate,
} from "@n8io/baseline-error-tracking/sentry";
import { loggerErrorListen } from "@n8io/baseline-logger";
import { resourceOpen } from "./resource-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

// The variables this file reads, which .env.schema describes. ENV fits.
export type ErrorTrackingEnv = Readonly<{
	APP_ENV: string;
	SENTRY_DSN?: string | null;
}>;

// With Sentry, the steps it returns add one that stops reporting and waits for the reports in
// flight at shutdown.
export const errorTrackingOpen = ({
	env,
	steps,
}: {
	env: ErrorTrackingEnv;
	steps: ShutdownSteps;
}): ShutdownSteps => {
	if (!env.SENTRY_DSN) return steps;
	const errorTracking = errorTrackingSentryCreate({
		dsn: env.SENTRY_DSN,
		environment: env.APP_ENV,
	});
	const stop = loggerErrorListen((error) => errorTracking.report(error));
	return resourceOpen({
		at: "last",
		close: async () => {
			stop();
			await errorTracking.close();
		},
		group: "resources",
		name: "error tracking",
		resource: errorTracking,
		steps,
	});
};

// Where the Server takes the browser's reports, and what hands them on. Null without a DSN: the route is
// then not mounted and no page reports. The DSN itself never reaches the browser.
export const errorTrackingOpenRelayGet = ({
	env,
}: {
	env: ErrorTrackingEnv;
}): { path: string; relay: ErrorTrackingSentryRelay } | null =>
	env.SENTRY_DSN
		? {
				path: "/error-reports",
				relay: errorTrackingSentryRelayCreate({
					dsn: env.SENTRY_DSN,
					environment: env.APP_ENV,
				}),
			}
		: null;
