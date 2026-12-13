import type { Page } from "playwright";

/** Collects the page's console errors and uncaught errors; read the array after the flow. */
export const uiConsoleErrorsCollect = (page: Page): string[] => {
	const consoleErrors: string[] = [];
	page.on("console", (message) => {
		if (message.type() === "error") consoleErrors.push(message.text());
	});
	page.on("pageerror", (error) => consoleErrors.push(error.message));
	return consoleErrors;
};
