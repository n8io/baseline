import type { Actor } from "@n8io/baseline-authn";
import { type CacheStore, cacheStoreMemoryCreate } from "@n8io/baseline-cache";
import type { PostgresPool } from "@n8io/baseline-postgres";
import { queueTestConsumerRun } from "@n8io/baseline-queue/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "../../../../../test/integration/integration-database.ts";
import { type Connections, connectionsOpen } from "../../../../connections.ts";
import { contextsCreate } from "../../../../contexts.ts";
import { fooInput, fooInputOther } from "../../testing/foo-input.ts";

// The cache's Event handler on a real queue; the cache piece owns this file.
const owner: Actor = { id: "owner", kind: "user", scopes: [] };
let connections: Connections;
let pgPool: PostgresPool;
let drop: () => Promise<void>;

beforeAll(async () => {
	const database = await integrationDatabaseCreate();
	drop = database.drop;
	connections = await connectionsOpen({
		role: "publisher",
		urls: { cache: "memory://", database: database.databaseUrl },
	});
	if (connections.database === "memory" || connections.events === "memory") {
		throw new Error("expected a real database");
	}
	pgPool = connections.database;
});

afterAll(async () => {
	for (const step of [...connections.intakes, ...connections.resources]) {
		await step.close();
	}
	await drop();
});

describe("the foo cache on Postgres", () => {
	it("clears the foo once the Worker handles its committed Event, though nothing ran in the request", async () => {
		if (connections.events === "memory") throw new Error("a real queue");
		const store = cacheStoreMemoryCreate();
		// Resolves when the first fill has landed, so the test reads the cache without waiting.
		const open: { filled?: () => void } = {};
		const filled = new Promise<void>((resolve) => {
			open.filled = resolve;
		});
		const cacheStore: CacheStore = {
			get: (key) => store.get(key),
			set: (entry) => store.set(entry),
			setIfAbsent: async (entry) => {
				const stored = await store.setIfAbsent(entry);
				open.filled?.();
				return stored;
			},
		};
		const { handlers, useCases } = contextsCreate({
			...connections,
			cacheStore,
		}).fooContext;
		// What the Server does at boot, so a publish reaches the handlers' queues.
		await connections.events.consumersSubscribe(handlers);
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const fooId = created.value.id;
		await useCases.fooGet(owner, { fooId });
		await filled;

		// The request commits the rename and dies before anything clears the cache.
		await useCases.fooUpdate(owner, { fooId, ...fooInputOther });
		const jobs = await pgPool.query<{ data: unknown }>(
			"SELECT data FROM queue.job WHERE name = $1 AND singleton_key = $2",
			["foo.foo-updated-cache.ordered", fooId],
		);
		expect(await useCases.fooGet(owner, { fooId })).toMatchObject({
			value: fooInput,
		});

		// A Worker later takes the Event the commit left behind.
		const consumer = handlers.find(
			(c) => c.queueName === "foo.foo-updated-cache",
		);
		if (!consumer) throw new Error("no cache handler");
		expect(jobs.rows).toHaveLength(1);
		expect(
			await queueTestConsumerRun({ consumer, data: jobs.rows[0]?.data }),
		).toEqual({ ok: true, value: undefined });
		expect(await useCases.fooGet(owner, { fooId })).toMatchObject({
			value: fooInputOther,
		});
	});
});
