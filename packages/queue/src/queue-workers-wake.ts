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
