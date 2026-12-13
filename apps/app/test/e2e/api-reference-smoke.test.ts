import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UiServer } from "../../scripts/ui-server.ts";
import { uiBrowserStart, uiBrowserStop } from "./ui-browser.ts";

// The api-reference Piece's page renders: Swagger UI at /api/v1/docs, with no sign-in. Its own file so
// `pnpm piece-remove api-reference` deletes it with the page.
let server: UiServer;
let browser: Browser;

beforeAll(async () => {
	({ browser, server } = await uiBrowserStart());
});

afterAll(() => uiBrowserStop({ browser, server }));

describe("api reference page", () => {
	it("renders Swagger UI from the OpenAPI document", async () => {
		const page = await browser.newPage();
		const consoleErrors: string[] = [];
		page.on("pageerror", (error) => consoleErrors.push(error.message));
		try {
			const response = await page.goto(
				new URL("/api/v1/docs", server.url).href,
			);
			expect(response?.status()).toBe(200);
			await page.locator(".swagger-ui").waitFor();
			expect(consoleErrors).toEqual([]);
		} finally {
			await page.context().close();
		}
	});
});
