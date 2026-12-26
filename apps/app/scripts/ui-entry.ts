// What `pnpm ui-shot --entry` and the browser tests know of the first page: its form and its entries' paths. A
// Project that replaces that page changes this file, and every browser test follows (docs/agents/ui.md).
import type { Page } from "playwright";

/** An entry's detail page: one segment for the list, two for an entry. */
export const uiEntryPathPattern: RegExp = /^\/[^/]+\/[^/]+$/;

const nameField = (page: Page) => page.getByLabel("Name");

/** Waits until the page shows the form: the list page's, which creates an entry, or a detail page's. */
export const uiEntryFormWait = (page: Page): Promise<void> =>
	nameField(page).waitFor();

/** Creates an entry from the list page and waits for its detail page, which shows `name`. */
export const uiEntryCreate = async ({
	name,
	page,
}: {
	name: string;
	page: Page;
}): Promise<void> => {
	await nameField(page).fill(name);
	await page.getByRole("button", { name: "Create" }).click();
	await page.waitForURL((url) => uiEntryPathPattern.test(url.pathname));
	await page.getByText(name, { exact: true }).waitFor();
};

/** Renames the entry whose detail page is open and waits until the page shows `name`. */
export const uiEntryRename = async ({
	name,
	page,
}: {
	name: string;
	page: Page;
}): Promise<void> => {
	await nameField(page).fill(name);
	await page.getByRole("button", { name: "Save" }).click();
	await page.getByText(name, { exact: true }).waitFor();
};
