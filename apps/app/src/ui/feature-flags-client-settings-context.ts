// `pnpm piece-remove feature-flags` deletes this file.
import { createContext, type RouterContext } from "react-router";

// The public settings the browser's flag client opens with, in the load context: server.ts sets them
// from featureFlagsOpenClientSettingsGet, and null when the browser has no client to open. What the keys
// mean is for src/feature-flags-open.ts and src/feature-flags-browser-open.ts alone.
export const featureFlagsClientSettingsContext: RouterContext<Record<
	string,
	string
> | null> = createContext<Record<string, string> | null>(null);
