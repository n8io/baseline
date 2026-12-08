// The browser's analytics client: the one place the browser picks OpenPanel. `pnpm piece-remove analytics` deletes this file.
import type { Analytics } from "@n8io/baseline-analytics";
import type { AnalyticsClientConfig } from "#ui/analytics-client-config.ts";

// The package is imported only here, when there is a client to open, so no page without a client ID
// loads it.
export const analyticsBrowserOpen = async (
	config: NonNullable<AnalyticsClientConfig>,
): Promise<Analytics> => {
	const { analyticsOpenpanelCreate } = await import("@n8io/baseline-analytics");
	return analyticsOpenpanelCreate({
		clientId: config.clientId,
		vendor: config.apiUrl ? { apiUrl: config.apiUrl } : null,
	});
};
