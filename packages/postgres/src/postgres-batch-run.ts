import { err, ok, type Result } from "@n8io/baseline-result";
import { sharedIntegerAssert } from "@n8io/baseline-shared";
import type {
	PostgresClient,
	PostgresTransactionRunPool,
} from "./postgres-pool.ts";
import { postgresTransactionRun } from "./postgres-transaction-run.ts";

/** What `postgresBatchRun` takes. */
export type PostgresBatchRunOptions<E> = {
	/**
	 * Runs one bounded statement (`... WHERE id IN (SELECT ... LIMIT limit)`) on the batch's
	 * client and returns how many rows it changed. Fewer than `limit` ends the run.
	 */
	batch: (input: {
		limit: number;
		pgClient: PostgresClient;
	}) => Promise<Result<number, E>>;
	/** Rows per batch. Default 1000. */
	batchSize?: number | null;
	/** The pool to check each batch's client out of. */
	pgPool: PostgresTransactionRunPool;
	/** Stops the run before the next batch once aborted; the batch in flight finishes. */
	signal?: AbortSignal | null;
	/** How long one batch may run before Postgres ends it. Default 5 s. */
	timeoutMs?: number | null;
};

/** What a finished `postgresBatchRun` reports. */
export type PostgresBatchRunSummary = {
	/** True when the signal stopped the run before a short batch did. */
	aborted: boolean;
	/** Batches that committed. */
	batches: number;
	/** Rows changed across them. */
	total: number;
};

/**
 * Runs `batch` in its own transaction, again and again, until one changes fewer than
 * `batchSize` rows, so each stays far under the transaction cap and a crash keeps the batches
 * already committed. A signal that aborts during the last, short batch still reports `aborted: false`. An err Result rolls that batch back and is returned; earlier batches stay.
 * Throws a TypeError on a `batch` that returns a count that is not a whole number of 0 or more, and at the call on a `batchSize` that is not a positive integer or is over 2147483647.
 */
export const postgresBatchRun = async <E>({
	batch,
	batchSize: batchSizeGiven,
	pgPool,
	signal,
	timeoutMs,
}: PostgresBatchRunOptions<E>): Promise<Result<PostgresBatchRunSummary, E>> => {
	const limit = batchSizeGiven ?? 1_000;
	sharedIntegerAssert({
		caller: "postgresBatchRun",
		max: 2_147_483_647,
		min: 1,
		name: "batchSize",
		value: limit,
	});
	let batches = 0;
	let total = 0;
	// mutates: local counters, so a long run keeps one frame instead of one per batch
	while (!signal?.aborted) {
		const changed = await postgresTransactionRun<number, E>({
			pgPool,
			timeoutMs: timeoutMs ?? null,
			work: (pgClient) => batch({ limit, pgClient }),
		});
		if (!changed.ok) {
			return err(changed.error);
		}
		if (!Number.isInteger(changed.value) || changed.value < 0) {
			throw new TypeError(
				`postgresBatchRun: batch must return a count of 0 or more, got ${changed.value}`,
			);
		}
		batches += 1;
		total += changed.value;
		if (changed.value < limit) {
			return ok({ aborted: false, batches, total });
		}
	}
	return ok({ aborted: true, batches, total });
};
