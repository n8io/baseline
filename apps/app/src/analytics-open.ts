// Analytics for an entry point: OpenPanel with a client ID and secret, else the debug log.
// `pnpm piece-remove analytics` deletes this file.
import {
	type Analytics,
	analyticsLoggerCreate,
	analyticsOpenpanelCreate,
} from "@n8io/baseline-analytics";
import { resourceOpen } from "./resource-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

// With OpenPanel, the steps it returns add one that waits for the sends in flight at shutdown.
export const analyticsOpen = ({
	apiUrl,
	clientId,
	clientSecret,
	steps,
}: {
	apiUrl?: string | null;
	clientId?: string | null;
	clientSecret?: string | null;
	steps: ShutdownSteps;
}): { analytics: Analytics; steps: ShutdownSteps } => {
	if (!clientId || !clientSecret)
		return { analytics: analyticsLoggerCreate(), steps };
	const analytics = analyticsOpenpanelCreate({
		clientId,
		clientSecret,
		vendor: apiUrl ? { apiUrl } : null,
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
