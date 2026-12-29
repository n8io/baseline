class BreakerOpenError extends Error {
	override name = "BreakerOpenError";

	constructor() {
		super("Circuit breaker is open");
	}
}

/** Whether a breaker lets calls through (`closed`), skips them (`open`) or has one probe call in flight (`half-open`). */
export type SharedBreakerState = "closed" | "half-open" | "open";

/** A breaker that skips work after repeated failures, from `sharedBreakerCreate`. */
export type SharedBreaker = {
	/** Runs `work`, or rejects with a `BreakerOpenError` without calling it while the breaker skips. */
	run: <T>(work: () => Promise<T>) => Promise<T>;
	/** `closed` lets calls through, `open` skips them, `half-open` has one probe in flight. */
	state: () => SharedBreakerState;
};

/**
 * Makes a breaker for an optional dependency that an outage would make slow. After
 * `failureThreshold` failures in a row it opens and skips `work` for `coolDownMs`, so callers
 * fail fast instead of each waiting out a timeout. Then one call is let through as a probe: its
 * success closes the breaker, its failure reopens it for another cool-down. Calls that arrive
 * while the probe runs are skipped. Pair it with `sharedTimeLimit` so a hung probe settles. A success resets the count. It owns no logging; read `state`
 * for a metric or a log line.
 */
export const sharedBreakerCreate = ({
	coolDownMs = 5000,
	failureThreshold = 5,
	now = Date.now,
}: {
	coolDownMs?: number;
	failureThreshold?: number;
	now?: () => number;
} = {}): SharedBreaker => {
	let failures = 0;
	let openedAt = Number.NEGATIVE_INFINITY;
	let probing = false;

	const state = (): SharedBreakerState => {
		if (probing) return "half-open";
		if (failures < failureThreshold) return "closed";
		return now() - openedAt < coolDownMs ? "open" : "half-open";
	};

	// Bumped whenever the breaker trips or closes, so a call that began before that
	// and settles later cannot move the count of the new period.
	let epoch = 0;

	const trip = () => {
		failures = failureThreshold;
		openedAt = now();
		epoch += 1;
	};

	const succeeded = ({
		probe,
		startedIn,
	}: {
		probe: boolean;
		startedIn: number;
	}) => {
		if (probe) {
			failures = 0;
			epoch += 1;
		} else if (startedIn === epoch) {
			failures = 0;
		}
	};

	const failed = ({
		probe,
		startedIn,
	}: {
		probe: boolean;
		startedIn: number;
	}) => {
		if (probe) {
			trip();
		} else if (startedIn === epoch) {
			failures += 1;
			if (failures >= failureThreshold) trip();
		}
	};

	const openError = (): BreakerOpenError => new BreakerOpenError();

	return {
		run: async (work) => {
			const before = state();
			if (before === "open" || probing) throw openError();
			const attempt = { probe: before === "half-open", startedIn: epoch };
			probing = attempt.probe;
			try {
				const value = await work();
				succeeded(attempt);
				return value;
			} catch (error) {
				failed(attempt);
				throw error;
			} finally {
				if (attempt.probe) probing = false;
			}
		},
		state,
	};
};
