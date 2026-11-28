/**
 * Makes a throttle for a warning that an outage would otherwise repeat on every call. Each call
 * of the returned function runs `warn` at most once per `intervalMs`, as told by `now`, and hands
 * it how many calls were swallowed since the last warning. The first call always warns. The caller
 * counts the failure itself, so a metric still sees every one.
 */
export const sharedWarnThrottle = ({
	intervalMs,
	now,
}: {
	intervalMs: number;
	now: () => number;
}): ((warn: (unlogged: number) => void) => void) => {
	let warnedAt = Number.NEGATIVE_INFINITY;
	let unlogged = 0;
	return (warn) => {
		if (now() - warnedAt < intervalMs) {
			unlogged += 1;
			return;
		}
		warn(unlogged);
		warnedAt = now();
		unlogged = 0;
	};
};
