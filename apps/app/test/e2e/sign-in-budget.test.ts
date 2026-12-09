// Reads and runs no file of the app; it writes only the Lighthouse report that CI asks for.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lighthouse from "lighthouse";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	type UiServer,
	uiServerPortFree,
	uiServerStart,
} from "../../scripts/ui-server.ts";
import {
	lighthouseFlags,
	lighthouseFlagsTestTimeoutMs,
} from "./lighthouse-flags.ts";
import { lighthouseMedianRun } from "./lighthouse-median-run.ts";
import { teardownLane, teardownRun } from "./teardown.ts";

// The sign-in page's performance budget. Lighthouse drives the Chromium Playwright launched, over its
// debugging port, and throttles by simulation, so one run is stable. Baseline on the production build
// (three runs): score 1, FCP and LCP 617 to 645 ms, TBT 0 to 27 ms, CLS 0, 1,446 bytes in 1 request.
// Each budget leaves several times that headroom, so a CI runner's noise passes and a real regression
// (a blocking script, an unoptimized image, a layout shift) fails.
const budget = {
	bytes: 20_000,
	clsMax: 0.1,
	lcpMsMax: 1_500,
	requestsMax: 5,
	scoreMin: 0.9,
	tbtMsMax: 200,
} as const;

let server: UiServer;
let browser: Browser;
let port: number;

beforeAll(async () => {
	server = await uiServerStart();
	port = await uiServerPortFree();
	browser = await chromium.launch({
		args: [`--remote-debugging-port=${port}`],
	});
});

afterAll(async () => {
	await teardownRun([
		teardownLane("browser", () => browser?.close()),
		teardownLane("stop", () => server?.[Symbol.asyncDispose]()),
	]);
});

describe("sign-in page performance budget", {
	timeout: lighthouseFlagsTestTimeoutMs,
}, () => {
	it("stays within the Lighthouse budget", async () => {
		const result = await lighthouseMedianRun(() =>
			lighthouse(new URL("/auth/sign-in", server.url).href, {
				logLevel: "error",
				onlyCategories: ["performance"],
				output: "json",
				port,
				...lighthouseFlags,
			}),
		);
		const lhr = result?.lhr;
		expect(lhr?.runtimeError).toBeUndefined();
		// CI sets LIGHTHOUSE_REPORT_DIR, so a failed budget comes with its long tasks and requests to read.
		const reportDir = process.env["LIGHTHOUSE_REPORT_DIR"];
		if (reportDir !== undefined && reportDir !== "") {
			mkdirSync(reportDir, { recursive: true });
			writeFileSync(
				join(reportDir, "sign-in.json"),
				JSON.stringify(lhr, null, 2),
			);
		}
		const numberOf = (id: string): number =>
			lhr?.audits[id]?.numericValue ?? Number.NaN;
		const requests = lhr?.audits["network-requests"]?.details;
		const requestCount =
			requests?.type === "table" ? requests.items.length : Number.NaN;
		const measured = {
			bytes: numberOf("total-byte-weight"),
			cls: numberOf("cumulative-layout-shift"),
			lcpMs: numberOf("largest-contentful-paint"),
			requests: requestCount,
			score: lhr?.categories["performance"]?.score ?? Number.NaN,
			tbtMs: numberOf("total-blocking-time"),
		};
		// A NaN fails every comparison below, so a missing audit fails the test instead of passing it.
		expect(measured.score).toBeGreaterThanOrEqual(budget.scoreMin);
		expect(measured.lcpMs).toBeLessThanOrEqual(budget.lcpMsMax);
		expect(measured.tbtMs).toBeLessThanOrEqual(budget.tbtMsMax);
		expect(measured.cls).toBeLessThanOrEqual(budget.clsMax);
		expect(measured.bytes).toBeLessThanOrEqual(budget.bytes);
		expect(measured.requests).toBeLessThanOrEqual(budget.requestsMax);
	});
});
