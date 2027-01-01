import { setImmediate } from "node:timers/promises";
import {
	type PostgresPool,
	postgresPoolCreate,
	postgresTransactionRun,
} from "@n8io/baseline-postgres";
import { ok } from "@n8io/baseline-result";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type Queue,
	queueConsumerCreate,
	queueCreate,
	queueEventsCreate,
	queueMigrate,
} from "./index.ts";
import { queueBossGet } from "./queue.ts";
import { queueWaitFor } from "./queue-wait-for.ts";

let pgPool: PostgresPool;
let queue: Queue;

beforeAll(async () => {
	const databaseUrl = await postgresTestDatabaseCreate();
	await queueMigrate({ databaseUrl });
	pgPool = postgresPoolCreate({ databaseUrl });
	queue = await queueCreate({ concurrency: 2, pgPool, role: "worker" });
});

afterAll(async () => {
	await queue.close();
	await pgPool.end();
});

describe("consumersStart settle of a lapsed claim", () => {
	it.each([
		{ outcome: "succeeds", topic: "done" },
		{ outcome: "throws", topic: "thrown" },
	] as const)(
		"leaves the newer attempt alone when the stale run $outcome",
		async ({ outcome, topic }) => {
			const boss = queueBossGet(queue, "test");
			const events = queueEventsCreate(queue);
			const stale = Promise.withResolvers<void>();
			const other = Promise.withResolvers<void>();
			const started = new Set<string>();
			// Two jobs in one fetch: the one that ends first is settled on its own, ahead of the fetch.
			const consumer = queueConsumerCreate({
				queueName: `billing.foo-${topic}`,
				eventName: `foo.${topic}`,
				schema: z.object({ fooId: z.string() }),
				run: async ({ fooId }) => {
					started.add(fooId);
					await (fooId === "foo_stale" ? stale.promise : other.promise);
					if (fooId === "foo_stale" && outcome === "throws") {
						throw new Error("Stale attempt failed");
					}
					return ok(undefined);
				},
			});
			const name = `billing.foo-${topic}.ordered`;
			await events.consumersSubscribe([consumer]);
			await boss.updateQueue(name, { retryBackoff: false, retryDelay: 0 });
			for (const fooId of ["foo_stale", "foo_other"]) {
				await postgresTransactionRun({
					pgPool,
					work: async (pgClient) => {
						await events
							.publisherCreate<Record<string, unknown>>(pgClient)
							.publish({
								data: { fooId },
								key: fooId,
								name: `foo.${topic}`,
							});
						return ok(undefined);
					},
				});
			}
			await events.consumersStart([consumer]);
			await queueWaitFor(() => expect(started.size).toBe(2), { wake: boss });
			const jobs = await boss.findJobs(name);
			const idGet = (key: string): string =>
				String(jobs.find((job) => job.singletonKey === key)?.id);
			const id = idGet("foo_stale");

			// The claim lapses and another worker takes the retry.
			await boss.fail(name, { id, retryCount: 0 });
			const [retried] = await boss.fetch(name, { includeMetadata: true });
			expect(retried).toMatchObject({ id, retryCount: 1 });

			stale.resolve();
			// The stale run ends first, so it is the one settled ahead of the fetch.
			await setImmediate();
			other.resolve();
			// The fetch settles its last job only once every earlier settle is done.
			await queueWaitFor(async () => {
				const [last] = await boss.findJobs(name, { id: idGet("foo_other") });
				expect(last?.state).toBe("completed");
			});

			const [after] = await boss.findJobs(name, { id });
			expect(after).toMatchObject({ retryCount: 1, state: "active" });
		},
	);
});
