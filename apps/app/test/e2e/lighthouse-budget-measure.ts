import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lighthouse from "lighthouse";
import { lighthouseFlags } from "./lighthouse-flags.ts";
import {
	lighthouseMedianRun,
	lighthouseMedianRunValue,
} from "./lighthouse-median-run.ts";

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

// The requests of one run that reached the network. React Router asks for its route manifest again when a
// live update's revalidation runs before the first answer is applied; the browser answers that one from its
// cache in no bytes, and whether it happens at all is a race.
export const lighthouseBudgetMeasureRequestCount = (
	items: readonly object[],
): number => {
	const sizes = items.map((item) => Reflect.get(item, "transferSize"));
	// A report without the field would count nothing and pass any budget.
	return sizes.every((size) => typeof size === "number")
		? sizes.filter((size) => size > 0).length
		: Number.NaN;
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
	const { median, runs } = await lighthouseMedianRun(() =>
		lighthouse(url, {
			logLevel: "error",
			onlyCategories: ["performance"],
			output: "json",
			port,
			...lighthouseFlags,
		}),
	);
	const lhr = median?.lhr;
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
	const requestCountOf = (run: (typeof runs)[number]): number => {
		const details = run?.lhr.audits["network-requests"]?.details;
		return details?.type === "table"
			? lighthouseBudgetMeasureRequestCount(details.items)
			: Number.NaN;
	};
	return {
		lhr,
		measured: {
			bytes: numberOf("total-byte-weight"),
			cls: numberOf("cumulative-layout-shift"),
			lcpMs: numberOf("largest-contentful-paint"),
			requests: lighthouseMedianRunValue(runs.map(requestCountOf)),
			score: lhr?.categories["performance"]?.score ?? Number.NaN,
			tbtMs: numberOf("total-blocking-time"),
		},
	};
};
