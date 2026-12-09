// Error reports for an entry point: with a DSN, every error the logger logs at error or fatal
// goes to Sentry; without one, errors are only logged. `pnpm piece-remove error-tracking` deletes
// this file.
import { errorTrackingSentryCreate } from "@n8io/baseline-error-tracking/sentry";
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
