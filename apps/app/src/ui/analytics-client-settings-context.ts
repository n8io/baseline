// `pnpm piece-remove analytics` deletes this file.
import { createContext, type RouterContext } from "react-router";

// The public OpenPanel settings, in the load context: server.ts sets them from OPENPANEL_CLIENT_ID and
// OPENPANEL_API_URL, and null without a client ID. The secret never goes here.
export const analyticsClientSettingsContext: RouterContext<{
	apiUrl: string | null;
	clientId: string;
} | null> = createContext<{ apiUrl: string | null; clientId: string } | null>(
	null,
);
