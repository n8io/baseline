import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UiServer } from "../../scripts/ui-server.ts";
import { uiBrowserStart, uiBrowserStop } from "./ui-browser.ts";
import { uiSignIn } from "./ui-sign-in.ts";

// The live Piece's hook on foo's detail page: the page opens its live stream once it renders, and the
// stream answers 200. foo is the Template's first Model and the one with live updates; a Project's first
// Model may have none, so the Render keeps this file out of Projects (templateFooPaths).
// `pnpm piece-remove live` deletes this file and the hook's lines in the page.
let server: UiServer;
let browser: Browser;

beforeAll(async () => {
	({ browser, server } = await uiBrowserStart());
});

afterAll(() => uiBrowserStop({ browser, server }));

describe("live updates on a foo's detail page", () => {
	it("opens the foo's live stream once the page renders", async () => {
		const context = await browser.newContext();
		const page = await context.newPage();
		try {
			await uiSignIn(page, server);

			const name = `live${Math.random().toString(36).slice(2, 10)}`;
			await page.getByLabel("Name").fill(name);
			await page.getByRole("button", { name: "Create" }).click();
			await page.getByText(name, { exact: true }).waitFor();

			const stream = page.waitForResponse((response) =>
				response.url().includes("/live/foo/"),
			);
			await page.reload();
			expect((await stream).status()).toBe(200);
		} finally {
			await context.close();
		}
	});
});
