// `pnpm piece-remove feature-flags` deletes this file.
import { createContext, type RouterContext } from "react-router";

// The client-side ID, in the load context: server.ts sets it from LAUNCHDARKLY_CLIENT_SIDE_ID.
export const featureFlagsClientSideIdContext: RouterContext<string | null> =
	createContext<string | null>(null);
