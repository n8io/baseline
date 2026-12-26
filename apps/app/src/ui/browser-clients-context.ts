import { createContext, type RouterContext } from "react-router";
import type { BrowserClients } from "../browser-clients.ts";

// What each client in the page opens with, in the load context: set by server.ts. What a
// client's keys mean is for the file that opens it alone.
export const browserClientsContext: RouterContext<BrowserClients> =
	createContext<BrowserClients>({});
