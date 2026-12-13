import type { Page } from "playwright";
import type { UiServer } from "../../scripts/ui-server.ts";

/** Signs in as the Dev user through the sign-in page's button and waits until the app has left /auth. */
export const uiSignIn = async (page: Page, server: UiServer): Promise<void> => {
	await page.goto(new URL("/auth/sign-in", server.url).href);
	await page.getByRole("button", { name: "Dev user" }).click();
	await page.waitForURL((url) => !url.pathname.startsWith("/auth/"));
};
