import { setTimeout as sleep } from "node:timers/promises";
import type { PgBoss } from "pg-boss";

/**
 * Wakes every worker of `boss` to poll now, instead of waiting out its poll delay, so a test
 * waits for the job and not for the clock.
 */
export const queueWorkersWake = (boss: PgBoss): void => {
	for (const wip of boss.getWipData()) {
		boss.notifyWorker(wip.id);
	}
};

/**
 * Runs `check` every `interval` ms until it returns without throwing, and rejects with its last
 * error once `timeout` ms have passed: a guard so a condition that never comes fails with what
 * the check saw, ahead of the test's own 5 s limit. With `wake`, the workers of that boss are woken
 * before each check. Resolves with what `check` returned.
 */
export const queueWaitFor = async <Value>(
	check: () => Promise<Value> | Value,
	{
		interval = 50,
		timeout = 4_000,
		wake,
	}: { interval?: number; timeout?: number; wake?: PgBoss } = {},
): Promise<Value> => {
	// The monotonic clock, so a test that pins Date.now cannot stop the deadline.
	const deadline = performance.now() + timeout;
	for (;;) {
		if (wake) {
			queueWorkersWake(wake);
		}
		try {
			return await check();
		} catch (error) {
			if (performance.now() >= deadline) {
				throw error;
			}
		}
		await sleep(interval);
	}
};
