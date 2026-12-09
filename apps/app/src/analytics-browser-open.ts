// The browser's analytics client: the one place the browser picks OpenPanel, from the settings
// analytics-open.ts sent with the page. `pnpm piece-remove analytics` deletes this file.
import type { Analytics } from "@n8io/baseline-analytics";

// The package is imported only here, when there is a client to open, so no page without a client ID
// loads it. Null when the settings name no client.
export const analyticsBrowserOpen = async ({
	settings,
}: {
	settings: Readonly<Record<string, string>>;
}): Promise<Analytics | null> => {
	const clientId = settings["clientId"];
	if (clientId === undefined) return null;
	const { analyticsOpenpanelCreate } = await import(
		"@n8io/baseline-analytics/openpanel"
	);
	const apiUrl = settings["apiUrl"];
	return analyticsOpenpanelCreate({
		clientId,
		vendor: apiUrl ? { apiUrl } : null,
	});
};
