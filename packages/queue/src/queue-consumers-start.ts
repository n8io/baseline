import {
	type Context,
	context,
	defaultTextMapGetter,
	ROOT_CONTEXT,
} from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import type { JobResult, PgBoss } from "pg-boss";
import { type Queue, queueBossGet, queueConcurrencyGet } from "./queue.ts";
import type { Consumer } from "./queue-consumer.ts";
import { queueConsumersSubscribe } from "./queue-consumers-subscribe.ts";
import { queueField } from "./queue-field.ts";
import { queueJobRun } from "./queue-job-run.ts";
import { queueLoggerDefault as logger } from "./queue-logger-default.ts";
import { queueOrderedName } from "./queue-ordered.ts";
import { queueOrderedKeyWake } from "./queue-ordered-key-wake.ts";
import { type QueueSlots, queueSlotsGet } from "./queue-slots.ts";

// The most jobs taken per fetch (each of another key).
const queueConsumerBatchSize = 10;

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
		rows.map((row: unknown) => {
			const traceContext = queueField(row, "trace_context");
			return [
				String(queueField(row, "id")),
				propagator.extract(
					ROOT_CONTEXT,
					typeof traceContext === "string"
						? JSON.parse(traceContext)
						: (traceContext ?? {}),
					defaultTextMapGetter,
				),
			];
		}),
	);
};

type ConsumerJob = {
	data: unknown;
	id: string;
	retryCount: number;
	singletonKey: string | null;
	sourceRootId: string | null;
};

// Runs one job in its Event's trace and gives its result; a throw is the job's failure, never this one's.
const consumerJobExecute = async ({
	consumer,
	job,
	traceContext,
}: {
	consumer: Consumer;
	job: ConsumerJob;
	traceContext: Context | undefined;
}): Promise<JobResult> => {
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
	try {
		await (traceContext ? context.with(traceContext, run) : run());
		return { id: job.id, status: "completed" };
	} catch (error) {
		return { id: job.id, output: error, status: "failed" };
	}
};

// Settles a job at once, so its key moves on; a failed settle is left to the results.
const consumerJobSettle = async ({
	boss,
	key,
	name,
	result,
	retryCount,
}: {
	boss: PgBoss;
	key: string | null;
	name: string;
	result: JobResult;
	retryCount: number;
}): Promise<void> => {
	// A bare id would also settle a newer attempt, once this one's claim has lapsed.
	const claim = { id: result.id, retryCount };
	const settle = async (): Promise<void> => {
		await (result.status === "completed"
			? boss.complete(name, claim)
			: boss.fail(name, claim, result.output));
		if (key !== null) {
			// This Worker fetches again only when the whole fetch ends; another may take the key now.
			await queueOrderedKeyWake(boss, { key, name });
		}
	};
	await settle().catch((err: unknown) => {
		logger().warn(
			{ err, queue: name },
			"Queue job could not be settled; the queue runs it again once its expiry passes",
		);
	});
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
					const traceContext = traceContexts.get(id);
					// A job pg-boss gave up while it waited for a slot (the fetch ran out of time, or the
					// worker is stopping) has been failed for a retry already: it is not started here.
					await slots.run(job.signal, async () => {
						const result = await consumerJobExecute({
							consumer,
							job,
							traceContext,
						});
						results.push(result);
						running -= 1;
						if (running > 0) {
							await consumerJobSettle({
								boss,
								key: job.singletonKey,
								name,
								result,
								retryCount: job.retryCount,
							});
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
