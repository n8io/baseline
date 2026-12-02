// The afterAll of an e2e file: the browser and the Server are independent, so they stop together, and
// when the whole teardown takes long, each stage's duration is logged. A hook that hits its timeout
// then comes with the stage that was slow (#815), not only "hook timed out".

/** How long a stage took. */
export type Timing = { ms: number; name: string };

// A teardown slower than this logs every stage; a quiet one logs nothing.
const slowMs = 1_000;

/** Runs one stage and resolves with its value and how long it took. */
export const teardownStageTimed = async <T>(
	name: string,
	run: () => Promise<T> | T,
): Promise<{ timing: Timing; value: T }> => {
	const start = performance.now();
	const value = await run();
	return { timing: { name, ms: Math.round(performance.now() - start) }, value };
};

/** A lane of one stage, for `teardownRun`. */
export const teardownLane =
	(name: string, run: () => Promise<unknown> | unknown) =>
	async (): Promise<readonly Timing[]> => [
		(await teardownStageTimed(name, run)).timing,
	];

/**
 * Runs the lanes at once. A lane runs its stages in order and resolves with their timings. Warns with
 * every stage's duration when the whole teardown took over a second.
 */
export const teardownRun = async (
	lanes: readonly (() => Promise<readonly Timing[]>)[],
): Promise<void> => {
	const start = performance.now();
	const timings = (await Promise.all(lanes.map((lane) => lane()))).flat();
	const totalMs = Math.round(performance.now() - start);
	if (totalMs <= slowMs) return;
	console.warn(
		`slow afterAll: ${totalMs} ms in total; ${timings
			.map(({ ms, name }) => `${name} ${ms} ms`)
			.join(", ")}`,
	);
};
