import { postgresPoolCreate } from "@n8io/baseline-postgres";
import {
	queueConsumerCreate,
	queueCreate,
	queueEventsCreate,
} from "@n8io/baseline-queue";
import { ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
	blockedKeysRun as blockedKeysCommandRun,
	blockedKeysRunLine,
} from "../../src/blocked-keys-run.ts";
import { integrationDatabaseCreate } from "./integration-database.ts";

const blocked = ["audit.sample-blocked", "sample_1"];

// A database whose Event sample_1 is failed, so its key is blocked. No Worker runs here, so the
// Event waits; failing it by hand blocks its key.
const blockedKeyCreate = async (stack: AsyncDisposableStack) => {
	const database = stack.use(await integrationDatabaseCreate());
	const pgPool = stack.use(
		postgresPoolCreate({ databaseUrl: database.databaseUrl }),
	);
	const queue = stack.use(await queueCreate({ pgPool, role: "publisher" }));
	const events = queueEventsCreate(queue);
	await events.consumersSubscribe([
		queueConsumerCreate({
			eventName: "sample.blocked",
			queueName: "audit.sample-blocked",
			run: async () => ok(undefined),
			schema: z.object({}),
		}),
	]);
	const pgClient = await pgPool.connect();
	try {
		await events
			.publisherCreate<{ "sample.blocked": Record<string, never> }>(pgClient)
			.publish({ data: {}, key: "sample_1", name: "sample.blocked" });
	} finally {
		pgClient.release();
	}
	await pgPool.query(
		"UPDATE queue.job SET state = 'failed', completed_on = now() WHERE name = 'audit.sample-blocked.ordered'",
	);
	return { databaseUrl: database.databaseUrl, queue };
};

describe("src/blocked-keys.ts on Postgres", () => {
	it("lists a blocked key and when it is deleted unless released", async () => {
		await using stack = new AsyncDisposableStack();
		const { queue } = await blockedKeyCreate(stack);

		const [listedKey] = await queue.blockedKeys();

		expect(await blockedKeysCommandRun(queue, [])).toBe(0);
		if (listedKey === undefined) throw new Error("no blocked key listed");
		const line = blockedKeysRunLine(listedKey);
		expect(line).toContain("audit.sample-blocked sample_1");
		expect(line).toContain(
			`deleted at ${listedKey.deleteAt.toISOString()} unless released`,
		);
	});

	// Commands run in-process: a spawn of the entry costs the whole preload (varlock, the loader hook,
	// the telemetry SDK: about 1 s alone, over 5 s on a busy runner). The memory guard is in-process too.
	it("exits 1 and releases nothing for a key that is not blocked", async () => {
		await using stack = new AsyncDisposableStack();
		const { queue } = await blockedKeyCreate(stack);

		const wrong = await blockedKeysCommandRun(queue, [
			"retry",
			"audit.sample-blocked",
			"sample_2",
		]);

		expect(wrong).toBe(1);
		expect(await queue.blockedKeys()).toHaveLength(1);
	});

	it("exits 1 and releases nothing for a command it does not know", async () => {
		await using stack = new AsyncDisposableStack();
		const { queue } = await blockedKeyCreate(stack);

		expect(await blockedKeysCommandRun(queue, ["skip", ...blocked])).toBe(1);
		expect(await queue.blockedKeys()).toHaveLength(1);
	});

	it("releases a key with retry", async () => {
		await using stack = new AsyncDisposableStack();
		const { queue } = await blockedKeyCreate(stack);

		expect(await blockedKeysCommandRun(queue, ["retry", ...blocked])).toBe(0);

		expect(await queue.blockedKeys()).toEqual([]);
	});

	it("releases a key with give-up", async () => {
		await using stack = new AsyncDisposableStack();
		const { queue } = await blockedKeyCreate(stack);

		expect(await blockedKeysCommandRun(queue, ["give-up", ...blocked])).toBe(0);

		expect(await queue.blockedKeys()).toEqual([]);
	});

	it("exits 1 when give-up has nothing left to release", async () => {
		await using stack = new AsyncDisposableStack();
		const { queue } = await blockedKeyCreate(stack);
		const [consumer, key] = blocked as [string, string];
		expect(await queue.blockedKeyGiveUp({ consumer, key })).toBe(true);

		expect(await blockedKeysCommandRun(queue, ["give-up", ...blocked])).toBe(1);
	});

	it("exits 1 on a memory database, which has no queue", async () => {
		expect(await blockedKeysCommandRun("memory", [])).toBe(1);
	});
});
