import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UiServer } from "../../scripts/ui-server.ts";
import { uiBrowserStart, uiBrowserStop } from "./ui-browser.ts";
import { uiConsoleErrorsCollect } from "./ui-console-errors.ts";
import { uiSignIn } from "./ui-sign-in.ts";

// The ui Piece's pages each render: the home redirect, the foo list and a foo's detail page. One
// page per test, a signed-in Actor, and no console errors. `pnpm piece-remove ui` deletes this file.
let server: UiServer;
let browser: Browser;

beforeAll(async () => {
	({ browser, server } = await uiBrowserStart());
});

afterAll(() => uiBrowserStop({ browser, server }));

describe("ui pages render", () => {
	it("renders the home redirect, the list and an entry's detail page", async () => {
		const context = await browser.newContext();
		const page = await context.newPage();
		const consoleErrors = uiConsoleErrorsCollect(page);
		try {
			await uiSignIn(page, server);

			await page.goto(new URL("/", server.url).href);
			expect(new URL(page.url()).pathname).not.toBe("/");
			await page.getByLabel("Name").waitFor();

			const name = `smoke${Math.random().toString(36).slice(2, 10)}`;
			await page.getByLabel("Name").fill(name);
			await page.getByRole("button", { name: "Create" }).click();
			await page.getByText(name, { exact: true }).waitFor();
			expect(new URL(page.url()).pathname).toMatch(/^\/[^/]+\/[^/]+$/);

			expect(consoleErrors).toEqual([]);
		} finally {
			await context.close();
		}
	});
});
