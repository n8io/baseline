// `pnpm piece-remove analytics` deletes this file.
import { createContext, type RouterContext } from "react-router";

// The public settings the browser's analytics client opens with, in the load context: server.ts sets
// them from analyticsOpenSettingsGet, and null when the browser has no client to open. What the keys
// mean is for src/analytics-open.ts and src/analytics-browser-open.ts alone.
export const analyticsClientSettingsContext: RouterContext<Record<
	string,
	string
> | null> = createContext<Record<string, string> | null>(null);
