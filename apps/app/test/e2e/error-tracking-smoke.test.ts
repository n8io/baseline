import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { retryUntil } from "../../scripts/retry-until.ts";
import type { UiServer } from "../../scripts/ui-server.ts";
import { uiBrowserStart, uiBrowserStop } from "./ui-browser.ts";
import { uiSignIn } from "./ui-sign-in.ts";

// An error in a real browser reaches the error tracker through the Server, without what may be private.
// `pnpm piece-remove error-tracking` deletes this file.
type Report = {
	breadcrumbs: { category: string; message?: string }[];
	exception: { values: { type: string }[] };
	request: { headers: Record<string, string>; url: string };
};

const bodies: string[] = [];
let ingest: Server;
let server: UiServer;
let browser: Browser;

// Stands in for the error tracker: keeps each report and answers 200.
const ingestStart = async (): Promise<Server> => {
	const started = createServer((request, response) => {
		let body = "";
		request.on("data", (chunk) => {
			body += String(chunk);
		});
		request.on("end", () => {
			bodies.push(body);
			response.end("{}");
		});
	});
	await new Promise<void>((resolve) => started.listen(0, "127.0.0.1", resolve));
	return started;
};

beforeAll(async () => {
	ingest = await ingestStart();
	const dsn = new URL("http://public@127.0.0.1/1");
	dsn.port = String((ingest.address() as AddressInfo).port);
	({ browser, server } = await uiBrowserStart({ SENTRY_DSN: dsn.href }));
});

afterAll(async () => {
	await uiBrowserStop({ browser, server });
	ingest?.closeAllConnections();
	ingest?.close();
});

// The report of the error whose class is `type`, once it has arrived.
const reportWait = async (type: string): Promise<Report> => {
	const waited = await retryUntil<Report>({
		attempt: async () => {
			const report = bodies
				.map((body): Report => JSON.parse(body.split("\n")[2] ?? "{}"))
				.find(({ exception }) => exception.values.at(-1)?.type === type);
			return report ? { done: true, value: report } : { done: false };
		},
		baseMs: 25,
		maxMs: 100,
		timeoutMs: 5_000,
	});
	if (!waited.ok) throw new Error(`no ${type} was reported`);
	return waited.value;
};

describe("errors in the browser", () => {
	it("reports an error nothing caught, the page and the click before it", async () => {
		const context = await browser.newContext();
		const page = await context.newPage();
		try {
			await uiSignIn(page, server);
			await page.waitForLoadState("networkidle");
			await page.evaluate(() => {
				const button = document.createElement("button");
				button.id = "break";
				button.textContent = "canary";
				button.addEventListener("click", () => {
					throw new RangeError("canary");
				});
				document.body.append(button);
				window.history.replaceState(null, "", "/lessons?q=canary");
			});
			await page.locator("#break").click();

			const report = await reportWait("RangeError");
			expect(
				report.breadcrumbs
					.filter(({ category }) => category === "ui.click")
					.at(-1)?.message,
			).toBe("html > body > button#break");
			expect(report.request.url).toBe(new URL("/lessons", server.url).href);
			expect(report.request.headers["User-Agent"]).toContain("Chrome");
			expect(bodies.join("\n")).not.toContain("canary");
		} finally {
			await context.close();
		}
	});

	it("reports an error thrown before the client has loaded", async () => {
		const context = await browser.newContext();
		const page = await context.newPage();
		const loading = Promise.withResolvers<void>();
		const thrown = Promise.withResolvers<void>();
		// Holds the client's file back until the page has thrown.
		await page.route("**/assets/sentry-browser-*.js", async (route) => {
			loading.resolve();
			await thrown.promise;
			await route.continue();
		});
		try {
			await uiSignIn(page, server);
			await loading.promise;
			await page.evaluate(() => {
				setTimeout(() => {
					throw new SyntaxError("early");
				});
				return new Promise((resolve) => setTimeout(resolve, 20));
			});
			thrown.resolve();
			expect((await reportWait("SyntaxError")).exception.values).toHaveLength(
				1,
			);
		} finally {
			thrown.resolve();
			await context.close();
		}
	});
});
