// Analytics for an entry point, and the one place the Server picks the analytics service: OpenPanel with
// a client ID and secret, else the debug log, so code never asks whether analytics are on. The browser's
// pick is src/analytics-browser-open.ts. Moving to another service edits these two files and the
// variables in .env.schema.
// `pnpm piece-remove analytics` deletes this file.
import {
	type Analytics,
	analyticsLoggerCreate,
} from "@n8io/baseline-analytics";
import {
	analyticsOpenpanelCreate,
	analyticsOpenpanelOrigins,
} from "@n8io/baseline-analytics/openpanel";
import { resourceOpen } from "./resource-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

// The variables this file reads, which .env.schema describes. ENV fits.
export type AnalyticsEnv = Readonly<
	Partial<
		Record<
			"OPENPANEL_API_URL" | "OPENPANEL_CLIENT_ID" | "OPENPANEL_CLIENT_SECRET",
			string | null
		>
	>
>;

// With OpenPanel, the steps it returns add one that waits for the sends in flight at shutdown.
export const analyticsOpen = ({
	env,
	steps,
}: {
	env: AnalyticsEnv;
	steps: ShutdownSteps;
}): { analytics: Analytics; steps: ShutdownSteps } => {
	if (!env.OPENPANEL_CLIENT_ID || !env.OPENPANEL_CLIENT_SECRET)
		return { analytics: analyticsLoggerCreate(), steps };
	const analytics = analyticsOpenpanelCreate({
		clientId: env.OPENPANEL_CLIENT_ID,
		clientSecret: env.OPENPANEL_CLIENT_SECRET,
		vendor: env.OPENPANEL_API_URL ? { apiUrl: env.OPENPANEL_API_URL } : null,
	});
	return {
		analytics,
		steps: resourceOpen({
			at: "last",
			group: "resources",
			name: "analytics",
			resource: analytics,
			steps,
		}),
	};
};

// What the page and the CSP need so the browser can send analytics, from the same variables as the
// server's pick above:
// - client: what the browser opens its client with, public by design: OpenPanel's client ID and, for a
//   self-hosted one, its API URL. Null without a client ID, and the browser then sends nothing. The
//   secret never goes here. analytics-browser-open.ts reads the keys.
// - origins: the origins that client sends to, for the CSP's `connect-src`.
export const analyticsOpenSettingsGet = ({
	env,
}: {
	env: AnalyticsEnv;
}): { client: Record<string, string> | null; origins: readonly string[] } => {
	if (!env.OPENPANEL_CLIENT_ID) return { client: null, origins: [] };
	return {
		client: {
			clientId: env.OPENPANEL_CLIENT_ID,
			...(env.OPENPANEL_API_URL ? { apiUrl: env.OPENPANEL_API_URL } : {}),
		},
		origins: analyticsOpenpanelOrigins({
			vendor: env.OPENPANEL_API_URL ? { apiUrl: env.OPENPANEL_API_URL } : null,
		}),
	};
};
