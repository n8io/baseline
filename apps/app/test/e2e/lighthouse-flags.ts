import type lighthouse from "lighthouse";

// With its defaults one Lighthouse run takes 5 s, 1 s of it a full-page screenshot nothing reads. The
// run still waits for the network and the CPU to be quiet before it stops measuring: shortening
// those windows moved the detail page's score from 0.9 or more to 0.83, so they stay at the defaults.
export const lighthouseFlags = {
	disableFullPageScreenshot: true,
} as const;

// What is left is Lighthouse's own fixed waits: 4.3 s on an idle machine, against Vitest's 5 s default.
// It is the one timeout the e2e tests keep: no fix in the tests shortens the audit without changing
// what it measures. A hung audit still fails.
export const lighthouseTestTimeoutMs = 30_000;

// Lighthouse scores one run, and one run on a shared runner varies by a few points of score and tens of
// milliseconds of TBT. Lighthouse CI's answer is to run each URL several times and assert on the median
// run, so one noisy run cannot fail a budget and a real regression still does. The median is by score.
export const lighthouseRuns = 3;

type LighthouseResult = Awaited<ReturnType<typeof lighthouse>>;

export const lighthouseMedianRun = async (
	run: () => Promise<LighthouseResult>,
): Promise<LighthouseResult> => {
	const results: LighthouseResult[] = [];
	for (let i = 0; i < lighthouseRuns; i++) results.push(await run());
	const scoreOf = (result: LighthouseResult): number =>
		result?.lhr?.categories["performance"]?.score ?? Number.NEGATIVE_INFINITY;
	const byScore = results.toSorted((a, b) => scoreOf(a) - scoreOf(b));
	return byScore[Math.floor(lighthouseRuns / 2)];
};
