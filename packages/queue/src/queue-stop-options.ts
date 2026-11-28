// What every pg-boss instance this Package opens is stopped with: wait up to 15 s for running
// jobs, then give up.
export const queueStopOptions = { graceful: true, timeout: 15_000 } as const;
