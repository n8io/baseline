import type lighthouse from "lighthouse";

// Lighthouse scores one run, and one run on a shared runner varies by a few points of score and tens of
// milliseconds of TBT. Lighthouse CI's answer is to run each URL several times and assert on the median
// run, so one noisy run cannot fail a budget and a real regression still does. The median is by score.
export const lighthouseMedianRunCount = 3;

type LighthouseResult = Awaited<ReturnType<typeof lighthouse>>;

export const lighthouseMedianRun = async (
	run: () => Promise<LighthouseResult>,
): Promise<LighthouseResult> => {
	const results: LighthouseResult[] = [];
	for (let i = 0; i < lighthouseMedianRunCount; i++) results.push(await run());
	const scoreOf = (result: LighthouseResult): number =>
		result?.lhr?.categories["performance"]?.score ?? Number.NEGATIVE_INFINITY;
	const byScore = results.toSorted((a, b) => scoreOf(a) - scoreOf(b));
	return byScore[Math.floor(lighthouseMedianRunCount / 2)];
};
