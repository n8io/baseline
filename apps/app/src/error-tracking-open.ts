// Error reports for an entry point: with a DSN, every error the logger logs at error or fatal
// goes to Sentry, and so do the errors in people's browsers; without one, both are only logged. The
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
	APP_RELEASE?: string | null;
	SENTRY_DSN?: string | null;
}>;

// With Sentry, the steps it returns add one that stops reporting and waits for the reports in
// flight at shutdown.
export const errorTrackingOpen = ({
	entryPoint,
	env,
	steps,
}: {
	entryPoint?: "server" | "worker" | "migrate" | null;
	env: ErrorTrackingEnv;
	steps: ShutdownSteps;
}): ShutdownSteps => {
	if (!env.SENTRY_DSN) return steps;
	const errorTracking = errorTrackingSentryCreate({
		dsn: env.SENTRY_DSN,
		entryPoint: entryPoint ?? null,
		environment: env.APP_ENV,
		vendor: env.APP_RELEASE ? { release: env.APP_RELEASE } : null,
	});
	const stop = loggerErrorListen((error, message) =>
		errorTracking.report(error, message),
	);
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

// Where the Server takes the browser's reports, and what logs each one and, with a DSN, hands it on. The
// DSN itself never reaches the browser.
export const errorTrackingOpenRelayGet = ({
	env,
}: {
	env: ErrorTrackingEnv;
}): { path: string; relay: ErrorTrackingSentryRelay } => ({
	path: "/error-reports",
	relay: errorTrackingSentryRelayCreate({
		dsn: env.SENTRY_DSN ?? null,
		environment: env.APP_ENV,
	}),
});
