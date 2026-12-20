import { spawn } from "node:child_process";
import { once } from "node:events";
import { postgresPoolCreate } from "@n8io/baseline-postgres";
import {
	type QueueBlockedKey,
	queueConsumerCreate,
	queueCreate,
	queueEventsCreate,
} from "@n8io/baseline-queue";
import { ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { childEnvCreate } from "../../scripts/child-env.ts";
import {
	blockedKeysRun as blockedKeysCommandRun,
	blockedKeysRunLine,
} from "../../src/blocked-keys-run.ts";
import { integrationDatabaseCreate } from "./integration-database.ts";

// `pnpm blocked-keys [retry|give-up <consumer> <key>]`, through the preload as in a pod.
const blockedKeysRun = async (
	databaseUrl: string,
	args: string[],
): Promise<{ code: number | null; output: string }> => {
	const child = spawn(
		"node",
		["--import", "./src/preload.ts", "src/blocked-keys.ts", ...args],
		{
			env: childEnvCreate({
				APP_ENV: "development",
				CACHE_URL: "memory://",
				DATABASE_URL: databaseUrl,
				// With an OTLP endpoint and no collector, the last export holds the exit for seconds.
				OTEL_LOGS_EXPORTER: "none",
				OTEL_METRICS_EXPORTER: "none",
				OTEL_TRACES_EXPORTER: "none",
			}),
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	let output = "";
	child.stdout.on("data", (chunk) => {
		output += chunk;
	});
	child.stderr.on("data", (chunk) => {
		output += chunk;
	});
	const [code] = await once(child, "exit");
	return { code: code as number | null, output };
};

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
		expect(listedKey).toBeDefined();
		const line = blockedKeysRunLine(listedKey as QueueBlockedKey);
		expect(line).toContain("audit.sample-blocked sample_1");
		expect(line).toContain(
			`deleted at ${listedKey?.deleteAt.toISOString()} unless released`,
		);
	});

	// Commands run in-process: the entry's own spawn costs the whole preload (about 1 s alone, 5 s on a
	// busy runner). The one spawn, the memory guard below, proves the entry boots through the preload.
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
		expect((await blockedKeysRun("memory://", [])).code).toBe(1);
	});
});
