import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lighthouse from "lighthouse";
import { expect } from "vitest";
import { lighthouseFlags } from "./lighthouse-flags.ts";
import { lighthouseMedianRun } from "./lighthouse-median-run.ts";

type LighthouseReport = NonNullable<
	Awaited<ReturnType<typeof lighthouse>>
>["lhr"];

export type LighthouseBudgetMeasured = {
	bytes: number;
	cls: number;
	lcpMs: number;
	requests: number;
	score: number;
	tbtMs: number;
};

// Runs Lighthouse's median run over `url` on the Chromium at `port` and reads the numbers a budget caps. A NaN
// fails every comparison, so a missing audit fails the test instead of passing it. When LIGHTHOUSE_REPORT_DIR is set
// (CI sets it), the full report is written there as `<reportName>.json`, so a failed budget comes with its long
// tasks and requests to read.
export const lighthouseBudgetMeasure = async ({
	port,
	reportName,
	url,
}: {
	port: number;
	reportName: string;
	url: string;
}): Promise<{
	lhr: LighthouseReport | undefined;
	measured: LighthouseBudgetMeasured;
}> => {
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
	const reportDir = process.env["LIGHTHOUSE_REPORT_DIR"];
	if (reportDir !== undefined && reportDir !== "") {
		mkdirSync(reportDir, { recursive: true });
		writeFileSync(
			join(reportDir, `${reportName}.json`),
			JSON.stringify(lhr, null, 2),
		);
	}
	const numberOf = (id: string): number =>
		lhr?.audits[id]?.numericValue ?? Number.NaN;
	const requests = lhr?.audits["network-requests"]?.details;
	return {
		lhr,
		measured: {
			bytes: numberOf("total-byte-weight"),
			cls: numberOf("cumulative-layout-shift"),
			lcpMs: numberOf("largest-contentful-paint"),
			requests: requests?.type === "table" ? requests.items.length : Number.NaN,
			score: lhr?.categories["performance"]?.score ?? Number.NaN,
			tbtMs: numberOf("total-blocking-time"),
		},
	};
};
