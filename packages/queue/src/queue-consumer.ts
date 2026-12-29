import type { Result } from "@n8io/baseline-result";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { Inbox } from "./queue-inbox.ts";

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
	/**
	 * Runs one validated Event. An ok or err Result completes the job, which never runs again; only a
	 * throw is retried and, after the last attempt, holds its key back.
	 */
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
