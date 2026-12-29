import type { Result } from "@n8io/baseline-result";

/** A UTC cron Schedule, made by `queueScheduleCreate`. */
export type Schedule = {
	readonly name: string;
	readonly cron: string;
	readonly run: () => Promise<Result<unknown, { type: string }>>;
};

/** What `queueScheduleCreate` takes: the Schedule's own fields. */
export type QueueScheduleOptions = {
	/** UTC, minute precision. */
	cron: string;
	/** `<context>.<use-case-words>` (foo.stale-archive). */
	name: string;
	/** What one tick runs; an err Result completes the job like ok, so it is not retried; a throw is. */
	run: () => Promise<Result<unknown, { type: string }>>;
};

/** A Schedule. name is `<context>.<use-case-words>`; cron is UTC, minute precision. */
export const queueScheduleCreate = ({
	cron,
	name,
	run,
}: QueueScheduleOptions): Schedule => ({ cron, name, run });

/** foo.stale-archive → SCHEDULE_FOO_STALE_ARCHIVE. Not exported from the Package. */
export const queueScheduleEnvName = (name: string): string =>
	`SCHEDULE_${name.toUpperCase().replaceAll(/[.-]/g, "_")}`;

// A Schedule's override in the entry point's ENV (or any object): a cron, or `off`. An
// undeclared or non-string item means none.
export const queueScheduleOverride = (
	env: object,
	name: string,
): string | undefined => {
	const value: unknown = Reflect.get(env, queueScheduleEnvName(name));
	return typeof value === "string" ? value : undefined;
};
