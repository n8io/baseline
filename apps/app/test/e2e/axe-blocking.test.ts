import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeBlocking } from "./axe-blocking.ts";

let browser: Browser;

beforeAll(async () => {
	browser = await chromium.launch();
});

afterAll(() => browser.close());

// A page of the faintest gray that passes on white, with `style` on the text.
const violationsOf = async (style: string): Promise<string[]> => {
	const page = await browser.newPage();
	try {
		await page.setContent(`<!doctype html>
			<html lang="en"><head><title>Fade</title><style>
				@keyframes fade { from { opacity: 0.1 } }
				@keyframes spin { to { rotate: 1turn } }
			</style></head>
			<body style="background: white; color: #767676"><main><h1 style="${style}">Text</h1></main></body></html>`);
		return await axeBlocking(page);
	} finally {
		await page.close();
	}
};

describe("axeBlocking", () => {
	it("checks a page once its entrance animations have ended", async () => {
		expect(await violationsOf("animation: fade 1s")).toEqual([]);
	});

	it("does not wait for an animation that never ends", async () => {
		expect(await violationsOf("animation: spin 1s infinite")).toEqual([]);
	});

	it("still reports text that stays too faint", async () => {
		expect(await violationsOf("opacity: 0.1")).toEqual([
			"color-contrast (serious)",
		]);
	});
});
