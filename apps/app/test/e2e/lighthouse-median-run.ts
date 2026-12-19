import type lighthouse from "lighthouse";

// Lighthouse scores one run, and one run on a shared runner varies by a few points of score and tens of
// milliseconds of TBT. Lighthouse CI's answer is to run each URL several times and assert on the median
// run, so one noisy run cannot fail a budget and a real regression still does. The median is by score.
// A request that arrives in one run and not in another moves the request count by one on the same code, so
// the request count is the median of the runs' counts, not the count of the median run.
export const lighthouseMedianRunCount = 3;

type LighthouseResult = Awaited<ReturnType<typeof lighthouse>>;

export const lighthouseMedianRunValue = (values: readonly number[]): number =>
	values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN;

export const lighthouseMedianRun = async (
	run: () => Promise<LighthouseResult>,
): Promise<{ median: LighthouseResult; runs: LighthouseResult[] }> => {
	const results: LighthouseResult[] = [];
	for (let i = 0; i < lighthouseMedianRunCount; i++) results.push(await run());
	const scoreOf = (result: LighthouseResult): number =>
		result?.lhr?.categories["performance"]?.score ?? Number.NEGATIVE_INFINITY;
	const byScore = results.toSorted((a, b) => scoreOf(a) - scoreOf(b));
	return {
		median: byScore[Math.floor(lighthouseMedianRunCount / 2)],
		runs: results,
	};
};
