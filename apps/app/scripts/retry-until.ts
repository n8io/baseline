// Shared by the maintainer scripts and the Template's own: polls until something is ready, with a
// deadline, and waits longer after each miss. Native TS, no dependencies.
//
// The deadline is an AbortSignal.timeout, so an attempt that hangs is cut off too (it gets the signal),
// and each wait is a node:timers/promises setTimeout on that signal. The wait doubles from `baseMs`
// up to `maxMs` and is jittered (half to all of it), so several waiters on one service do not ask in
// step. It gives up, rather than sleeping past the deadline, when the next wait would end after it.
import { setTimeout } from "node:timers/promises";

/** What an attempt says: done with a value, or not yet. */
export type RetryUntilStep<T> = { done: false } | { done: true; value: T };

export type RetryUntilResult<T> =
	| { attempts: number; ok: false }
	| { attempts: number; ok: true; value: T };

export const retryUntil = async <T>({
	attempt,
	attemptsMax,
	baseMs,
	maxMs,
	onWait,
	random,
	signal,
	timeoutMs,
}: {
	/** One try. The signal aborts at the deadline (or when `signal` aborts): pass it to a fetch. */
	attempt: (info: {
		attempt: number;
		signal: AbortSignal;
	}) => Promise<RetryUntilStep<T>>;
	attemptsMax?: number | null;
	/** The first wait, before jitter. Default 1 s. */
	baseMs?: number | null;
	/** The longest wait, before jitter. Default 16 times `baseMs`. */
	maxMs?: number | null;
	/** Called before each wait, for a status line. */
	onWait?: ((info: { attempt: number; delayMs: number }) => void) | null;
	/** A number in [0, 1) for the jitter; tests pass a fixed one. */
	random?: (() => number) | null;
	/** Aborts the whole wait early, as well as the deadline. */
	signal?: AbortSignal | null;
	timeoutMs: number;
}): Promise<RetryUntilResult<T>> => {
	const base = baseMs ?? 1_000;
	const cap = maxMs ?? base * 16;
	// biome-ignore lint/plugin: the jitter spreads waiters out; it is not a token, an id or a secret.
	const jitter = random ?? Math.random;
	const started = performance.now();
	const deadline = AbortSignal.timeout(Math.ceil(timeoutMs));
	const stop =
		signal === undefined || signal === null
			? deadline
			: AbortSignal.any([deadline, signal]);
	for (let n = 1; ; n++) {
		const step = await attempt({ attempt: n, signal: stop });
		if (step.done) return { attempts: n, ok: true, value: step.value };
		if (stop.aborted || n >= (attemptsMax ?? Number.POSITIVE_INFINITY)) {
			return { attempts: n, ok: false };
		}
		const ceiling = Math.min(cap, base * 2 ** (n - 1));
		const delayMs = ceiling / 2 + (ceiling / 2) * jitter();
		if (performance.now() - started + delayMs > timeoutMs) {
			return { attempts: n, ok: false };
		}
		onWait?.({ attempt: n, delayMs });
		try {
			await setTimeout(delayMs, undefined, { signal: stop });
		} catch {
			// The deadline or the caller's signal cut the wait short.
			return { attempts: n, ok: false };
		}
	}
};
