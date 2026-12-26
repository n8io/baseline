import { type Browser, chromium } from "playwright";
import { type UiServer, uiServerStart } from "../../scripts/ui-server.ts";
import { teardownLane, teardownRun } from "./teardown.ts";

/** The Server and the browser one e2e file shares. */
export type UiBrowser = { browser: Browser; server: UiServer };

/** Boots the Server, with `env` added to its variables, and launches Chromium. */
export const uiBrowserStart = async (
	env: Record<string, string> | null = null,
): Promise<UiBrowser> => ({
	server: await uiServerStart({ env }),
	browser: await chromium.launch(),
});

/** The afterAll of an e2e file: closes the browser and stops the Server together. */
export const uiBrowserStop = (started: Partial<UiBrowser>): Promise<void> =>
	teardownRun([
		teardownLane("browser", () => started.browser?.close()),
		teardownLane("stop", () => started.server?.[Symbol.asyncDispose]()),
	]);
