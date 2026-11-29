import type { Result } from "@n8io/baseline-result";
import {
	type Context,
	context,
	defaultTextMapGetter,
	ROOT_CONTEXT,
} from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { JobResult, PgBoss } from "pg-boss";
import { type Queue, queueBossGet, queueConcurrencyGet } from "./queue.ts";
import type { Inbox } from "./queue-inbox.ts";
import { queueJobRun } from "./queue-job-run.ts";
import { queueOrderedName } from "./queue-ordered.ts";
import { type QueueSlots, queueSlotsGet } from "./queue-slots.ts";
import { queueWithDeadLetterCreate } from "./queue-with-dead-letter.ts";

/** An Event handler on the queue, made by `queueConsumerCreate`. */
export type Consumer = {
	readonly queueName: string;
	readonly eventName: string;
	/** Parses and runs one job's data; a parse failure throws, which fails the job. */
	readonly run: (
		data: unknown,
		inbox: Inbox,
	) => Promise<Result<unknown, { type: string }>>;
};

// Where an issue is in the Event, as `items.0.name`; the Event itself is the empty path.
const issuePath = (issue: StandardSchemaV1.Issue): string =>
	(issue.path ?? [])
		.map((segment) =>
			String(typeof segment === "object" ? segment.key : segment),
		)
		.join(".");

/** What `queueConsumerCreate` takes. */
export type QueueConsumerOptions<S extends StandardSchemaV1> = {
	/** The Event it handles, as published (order.placed). */
	eventName: string;
	/**
	 * `<handling context>.<event model>-<event verb>` (billing.order-placed); also the Inbox
	 * `consumer` key.
	 */
	queueName: string;
	/** Runs one validated Event; an err Result fails the job and holds its key back. */
	run: (
		event: StandardSchemaV1.InferOutput<S>,
		inbox: Inbox,
	) => Promise<Result<unknown, { type: string }>>;
	/** Any Standard Schema (https://standardschema.dev): a Zod, Valibot or ArkType schema as it is. */
	schema: S;
};

/** An Event handler that validates each Event with `schema`, then calls `run` with its output. */
export const queueConsumerCreate = <S extends StandardSchemaV1>({
	eventName,
	queueName,
	run,
	schema,
}: QueueConsumerOptions<S>): Consumer => ({
	eventName,
	queueName,
	run: async (data, inbox) => {
		const result = await schema["~standard"].validate(data);
		if (result.issues !== undefined) {
			// Paths only, never a validator's message: it may repeat the Event's values, and this
			// error is logged and kept on the job. A path does include a record's or map's keys.
			const paths = [...new Set(result.issues.map(issuePath))]
				.filter((path) => path !== "")
				.join(", ");
			throw new Error(
				`Event failed validation for ${queueName}${paths === "" ? "" : ` at ${paths}`}`,
			);
		}
		return run(result.value, inbox);
	},
});

// A fetch whose jobs are not all done after this long has its unfinished jobs failed and retried,
// so a hung Consumer holds its key, and the jobs fetched with it, for five minutes at most.
const queueConsumerExpireSeconds = 300;

// The most jobs taken per fetch (each of another key).
const queueConsumerBatchSize = 10;

/**
 * A publish copies an Event only into queues already subscribed to it, so every instance that may
 * publish subscribes at boot. Safe to repeat on any number of instances.
 */
export const queueConsumersSubscribe = async (
	queue: Queue,
	consumers: readonly Consumer[],
): Promise<void> => {
	const boss = queueBossGet(queue, "queueEventsCreate");
	for (const consumer of consumers) {
		const name = queueOrderedName(consumer.queueName);
		await queueWithDeadLetterCreate({
			boss,
			deadLetter: `${consumer.queueName}.dead`,
			expireInSeconds: queueConsumerExpireSeconds,
			name,
			// One key's jobs strictly one after another, on every Worker together; a failed job holds its
			// key back while it waits for a retry, and for good once it has none left.
			policy: "key_strict_fifo",
		});
		await boss.subscribe(queueOrderedName(consumer.eventName), name);
	}
};

// The inbox key that makes a repeated job a no-op. A retry keeps the job id, but a redrive from the
// dead-letter queue makes a new job; sourceRootId is the first job's id, kept through every dead
// letter and redrive, so the event keeps one id however often it comes back.
const consumerEventId = (job: {
	id: string;
	sourceRootId: string | null;
}): string => job.sourceRootId ?? job.id;

const propagator = new W3CTraceContextPropagator();

// pg-boss runs a fetch of one job in the publishing request's trace, but a fetch of several in a
// trace of its own. This reads what each job's publish stored, so every Consumer still runs in the
// trace of its Event.
const consumerTraceContexts = async (
	boss: PgBoss,
	jobs: { id: string; name: string }[],
): Promise<Map<string, Context>> => {
	const [first] = jobs;
	if (jobs.length < 2 || first === undefined) {
		return new Map();
	}
	// A failed read costs the jobs their trace, never their run.
	const { rows } = await boss
		.getDb()
		.executeSql(
			"SELECT id, trace_context FROM queue.job WHERE name = $1 AND id = ANY($2::uuid[])",
			[first.name, jobs.map((job) => job.id)],
		)
		.catch(() => ({ rows: [] }));
	return new Map(
		(rows as { id: string; trace_context: unknown }[]).map((row) => [
			row.id,
			propagator.extract(
				ROOT_CONTEXT,
				typeof row.trace_context === "string"
					? JSON.parse(row.trace_context)
					: (row.trace_context ?? {}),
				defaultTextMapGetter,
			),
		]),
	);
};

// Works one queue for a Consumer. Up to `lanes` jobs of a fetch run at once, each holding one of
// the process's `slots` while it runs. A fetch that brought jobs is followed by the next at once, so a
// backlog (one busy key included, which gives one job per fetch) drains without waiting for a
// poll; an empty fetch goes back to polling. Each job is settled the moment it ends, so its key
// moves on while slower jobs of the same fetch still run, and one failed job fails alone. The
// fetch's last job to end is left to the results returned at the end, which pg-boss settles in
// its own statement anyway (it skips a job already settled): settling it first as well would cost
// one more round trip per fetch, and a busy key gets one job per fetch. Those results also settle
// what an early settle could not.
const consumerWork = async ({
	boss,
	consumer,
	lanes,
	name,
	options,
	slots,
}: {
	boss: PgBoss;
	consumer: Consumer;
	lanes: number;
	name: string;
	options: { batchSize: number; pollingIntervalSeconds: number };
	slots: QueueSlots;
}): Promise<void> => {
	const workerId = await boss.work(
		name,
		{ ...options, includeMetadata: true, perJobResults: true },
		async (jobs) => {
			boss.notifyWorker(workerId);
			const traceContexts = await consumerTraceContexts(boss, jobs);
			const results: JobResult[] = [];
			const waiting = [...jobs];
			// The jobs of this fetch still to end: the last one is left to the results.
			let running = jobs.length;
			const lane = async (): Promise<void> => {
				for (let job = waiting.shift(); job; job = waiting.shift()) {
					const { id } = job;
					const run = (): Promise<void> =>
						queueJobRun({
							job: { key: job.singletonKey, retryCount: job.retryCount },
							queueName: consumer.queueName,
							work: () =>
								consumer.run(job.data, {
									consumer: consumer.queueName,
									eventId: consumerEventId(job),
								}),
						});
					const traceContext = traceContexts.get(id);
					// A job pg-boss gave up while it waited for a slot (the fetch ran out of time, or the
					// worker is stopping) has been failed for a retry already: it is not started here.
					await slots.run(job.signal, async () => {
						try {
							await (traceContext ? context.with(traceContext, run) : run());
							results.push({ id, status: "completed" });
							running -= 1;
							if (running > 0) {
								await boss.complete(name, id).catch(() => undefined);
							}
						} catch (error) {
							results.push({ id, output: error, status: "failed" });
							running -= 1;
							if (running > 0) {
								await boss
									.fail(name, id, error as Error)
									.catch(() => undefined);
							}
						}
					});
				}
			};
			await Promise.all(Array.from({ length: lanes }, () => lane()));
			return results;
		},
	);
};

/** Subscribes, then starts a worker per consumer (Worker process only). */
export const queueConsumersStart = async (
	queue: Queue,
	consumers: readonly Consumer[],
): Promise<void> => {
	await queueConsumersSubscribe(queue, consumers);
	const boss = queueBossGet(queue, "queueEventsCreate");
	const lanes = queueConcurrencyGet(queue);
	const slots = queueSlotsGet(queue);
	for (const consumer of consumers) {
		await consumerWork({
			boss,
			consumer,
			lanes,
			name: queueOrderedName(consumer.queueName),
			// No more than can run at once: a job fetched beyond that only waits while its fetch's
			// time runs.
			options: {
				batchSize: Math.min(queueConsumerBatchSize, lanes),
				pollingIntervalSeconds: 2,
			},
			slots,
		});
	}
};
