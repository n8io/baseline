import {
	analyticsOpenpanelApiUrlDefault,
	analyticsOpenpanelApiUrlParse,
} from "./analytics-openpanel-api-url.ts";

/**
 * The origin a browser sends to when it opens OpenPanel with `vendor.apiUrl`, for a page's
 * Content Security Policy `connect-src`. Without an `apiUrl` it is OpenPanel cloud's. Throws the
 * same `TypeError` as `analyticsOpenpanelCreate` for an `apiUrl` that is not a plain https URL.
 */
export const analyticsOpenpanelOrigin = (apiUrl?: string | null): string =>
	new URL(
		analyticsOpenpanelApiUrlParse(apiUrl || analyticsOpenpanelApiUrlDefault),
	).origin;
