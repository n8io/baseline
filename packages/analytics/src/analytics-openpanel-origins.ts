import {
	analyticsOpenpanelApiUrlDefault,
	analyticsOpenpanelApiUrlParse,
} from "./analytics-openpanel-api-url.ts";

/**
 * The origins a browser sends to when it opens OpenPanel with the same `vendor`, for a page's
 * Content Security Policy `connect-src`. Without `vendor.apiUrl` it is OpenPanel cloud's. Throws
 * the same `TypeError` as `analyticsOpenpanelCreate` for an `apiUrl` that is not a plain https URL.
 */
export const analyticsOpenpanelOrigins = ({
	vendor,
}: {
	vendor?: { apiUrl?: string | null } | null;
} = {}): readonly string[] => [
	analyticsOpenpanelApiUrlParse(
		vendor?.apiUrl || analyticsOpenpanelApiUrlDefault,
	).origin,
];
