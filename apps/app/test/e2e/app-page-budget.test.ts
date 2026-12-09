import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import lighthouse from "lighthouse";
import { type BrowserContext, chromium, type Page } from "playwright";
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
import { teardownLane, teardownRun, teardownStepTimed } from "./teardown.ts";

// Reads and runs no file of the app, only a temporary browser profile and pgrep.
// The app's own pages' performance budget: the list page and an entry's detail page. They sit behind
// sign-in, so Playwright signs in as the Dev user first; Lighthouse then drives the same Chromium over
// its debugging port and shares the persistent context's cookies. This is separate from the sign-in
// budget because these pages carry the whole React bundle, uncompressed. Baseline on main: list page
// 683,849 bytes in 11 requests, LCP 980 ms, TBT 0, CLS 0, score 1; detail page 726,141 bytes in 13
// requests, LCP 912 ms, TBT 1 ms, CLS 0, score 1. A smaller bundle or compression should lower the
// bytes later; tighten the budget then. The headroom absorbs a CI runner's noise.
const budget = {
	bytes: 900_000,
	clsMax: 0.1,
	lcpMsMax: 2_000,
	requestsMax: 16,
	scoreMin: 0.9,
	tbtMsMax: 300,
} as const;

let server: UiServer;
let context: BrowserContext;
let page: Page;
let port: number;
let userDataDir: string;
let detailUrl: string;
let listUrl: string;

const detailPath = /^\/[^/]+\/[^/]+$/;

// The Server boot and the browser launch need nothing from each other, so they overlap: on a loaded
// 2-CPU runner the boot alone took over half of beforeAll's 10 s.
beforeAll(async () => {
	userDataDir = mkdtempSync(join(tmpdir(), "budget-"));
	port = await uiServerPortFree();
	[server, context] = await Promise.all([
		uiServerStart(),
		chromium.launchPersistentContext(userDataDir, {
			args: [`--remote-debugging-port=${port}`],
		}),
	]);
	page = await context.newPage();
	await page.goto(new URL("/auth/sign-in", server.url).href);
	await page.getByRole("button", { name: "Dev user" }).click();
	await page.waitForURL((url) => !url.pathname.startsWith("/auth/"));
	// Where sign-in lands: the list itself, not the "/" that redirects to it.
	listUrl = page.url();
	await page.getByLabel("Name").fill(`budget${Date.now().toString(36)}`);
	await page.getByRole("button", { name: "Create" }).click();
	await page.waitForURL((url) => detailPath.test(url.pathname));
	detailUrl = page.url();
});

// Playwright's close() waits for Chromium to exit, then removes the profile with a retrying rm. Chromium's
// child processes are still exiting and keep writing there, so on a loaded 2-CPU runner it took up to
// 10 s and hit the hook timeout. Killing the browser's process group, and removing the profile this file
// owns once, takes about 0.2 s. Lighthouse has finished with the browser by then. The Server's stop is
// independent of all that, so it runs beside it, and a teardown over 1 s logs each step's duration.
afterAll(async () => {
	await teardownRun([
		async () => {
			const pgrep = await teardownStepTimed("pgrep", async () => {
				const { stdout } = await promisify(execFile)("pgrep", [
					"-f",
					`--remote-debugging-port=${port}`,
				]).catch(() => ({ stdout: "" }));
				return stdout.split("\n").filter((line) => line !== "");
			});
			const kill = await teardownStepTimed("kill", () => {
				for (const pid of pgrep.value) {
					try {
						process.kill(-Number(pid), "SIGKILL");
					} catch {
						// not a group leader, or already gone
					}
				}
			});
			const rm = await teardownStepTimed("rmSync", () => {
				rmSync(userDataDir, { force: true, recursive: true });
			});
			return [pgrep.timing, kill.timing, rm.timing];
		},
		// The Server does not depend on the browser, so it stops while the browser's files are removed.
		teardownLane("stop", () => server?.[Symbol.asyncDispose]()),
	]);
});

type Measured = {
	bytes: number;
	cls: number;
	lcpMs: number;
	report: string;
	requests: number;
	score: number;
	tbtMs: number;
};

// When LIGHTHOUSE_REPORT_DIR is set (CI sets it), each run's full Lighthouse report is written there,
// so a failed budget comes with the LCP element and every request's timing to read, not only the numbers.
const reportWrite = (url: string, lhr: unknown) => {
	const dir = process.env["LIGHTHOUSE_REPORT_DIR"];
	if (dir === undefined || dir === "") return;
	mkdirSync(dir, { recursive: true });
	const name =
		new URL(url).pathname.replace(/[^\w]+/g, "_").replace(/^_|_$/g, "") ||
		"root";
	writeFileSync(join(dir, `${name}.json`), JSON.stringify(lhr, null, 2));
};

// On a failure the report names every metric and each audit that did not score 1, with the long
// tasks, so the number that moved shows its cause.
const measure = async (url: string): Promise<Measured> => {
	const result = await lighthouseMedianRun(() =>
		lighthouse(url, {
			logLevel: "error",
			onlyCategories: ["performance"],
			output: "json",
			port,
			...lighthouseFlags,
		}),
	);
	const lhr = result?.lhr;
	expect(lhr?.runtimeError).toBeUndefined();
	reportWrite(url, lhr);
	const numberOf = (id: string): number =>
		lhr?.audits[id]?.numericValue ?? Number.NaN;
	const requests = lhr?.audits["network-requests"]?.details;
	const measured = {
		bytes: numberOf("total-byte-weight"),
		cls: numberOf("cumulative-layout-shift"),
		lcpMs: numberOf("largest-contentful-paint"),
		requests: requests?.type === "table" ? requests.items.length : Number.NaN,
		score: lhr?.categories["performance"]?.score ?? Number.NaN,
		tbtMs: numberOf("total-blocking-time"),
	};
	const audits = Object.values(lhr?.audits ?? {})
		.filter((audit) => audit.score !== null && audit.score < 1)
		.map(
			(audit) =>
				`  - ${audit.id}: score ${audit.score}, ${audit.displayValue ?? ""}`,
		);
	const longTasks = lhr?.audits["long-tasks"]?.details;
	const tasks =
		longTasks?.type === "table"
			? longTasks.items.map(
					(item) =>
						`  - ${String(item["url"] ?? "(no url)")} ${Math.round(Number(item["duration"] ?? 0))} ms at ${Math.round(Number(item["startTime"] ?? 0))} ms`,
				)
			: [];
	const report = [
		url,
		`score ${measured.score}, LCP ${measured.lcpMs} ms, TBT ${measured.tbtMs} ms, CLS ${measured.cls}, bytes ${measured.bytes}, requests ${measured.requests}`,
		"audits below 1:",
		...audits,
		"long tasks:",
		...tasks,
	].join("\n");
	return { ...measured, report };
};

// A NaN fails every comparison, so a missing audit fails the test instead of passing it.
const withinBudget = (measured: Measured) => {
	const { report } = measured;
	expect(measured.score, report).toBeGreaterThanOrEqual(budget.scoreMin);
	expect(measured.lcpMs, report).toBeLessThanOrEqual(budget.lcpMsMax);
	expect(measured.tbtMs, report).toBeLessThanOrEqual(budget.tbtMsMax);
	expect(measured.cls, report).toBeLessThanOrEqual(budget.clsMax);
	expect(measured.bytes, report).toBeLessThanOrEqual(budget.bytes);
	expect(measured.requests, report).toBeLessThanOrEqual(budget.requestsMax);
};

describe("app pages performance budget", {
	timeout: lighthouseFlagsTestTimeoutMs,
}, () => {
	it("keeps the list page within the Lighthouse budget", async () => {
		withinBudget(await measure(listUrl));
	});

	it("keeps an entry's detail page within the Lighthouse budget", async () => {
		withinBudget(await measure(detailUrl));
	});
});
