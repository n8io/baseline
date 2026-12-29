import { createServer, connect as netConnect, type Socket } from "node:net";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { type PostgresPool, postgresPoolCreate } from "@n8io/baseline-postgres";
import { ok } from "@n8io/baseline-result";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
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
import { queueLoggerDefault } from "./queue-logger-default.ts";
import { queueWaitFor } from "./queue-wait-for.ts";

// The tests are the caller here.
const bossGet = (queue: Queue) => queueBossGet(queue, "test");

// A TCP proxy in front of the test Postgres that can play a failover for this file alone: while
// frozen, open connections go silent without closing (a primary that died) and new ones are
// accepted but never answered. Unfreezing drops them all, so the next connect reaches Postgres.
const proxyStart = async (target: URL) => {
	let frozen = false;
	const sockets = new Set<Socket>();
	const server = createServer((client) => {
		sockets.add(client);
		client.on("error", () => undefined);
		client.on("close", () => sockets.delete(client));
		if (frozen) {
			return;
		}
		const upstream = netConnect(Number(target.port), target.hostname);
		sockets.add(upstream);
		upstream.on("error", () => client.destroy());
		upstream.on("close", () => {
			sockets.delete(upstream);
			client.destroy();
		});
		client.on("close", () => upstream.destroy());
		client.pipe(upstream);
		upstream.pipe(client);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (address === null || typeof address === "string") {
		throw new Error("no port");
	}
	const url = new URL(target);
	url.hostname = "127.0.0.1";
	url.port = String(address.port);
	return {
		close: async () => {
			for (const socket of sockets) socket.destroy();
			await new Promise((resolve) => server.close(resolve));
		},
		freeze: () => {
			frozen = true;
			for (const socket of sockets) {
				socket.unpipe();
				socket.pause();
			}
		},
		unfreeze: () => {
			frozen = false;
			for (const socket of sockets) socket.destroy();
		},
		url: url.toString(),
	};
};

let proxy: Awaited<ReturnType<typeof proxyStart>>;
let pgPool: PostgresPool;
let queue: Queue;
// The time the queue reads, when the test has set it.
let clockAt: number | undefined;

beforeAll(async () => {
	const databaseUrl = await postgresTestDatabaseCreate();
	await queueMigrate({ databaseUrl });
	proxy = await proxyStart(new URL(databaseUrl));
	// The Template's Worker pool, with short timeouts so each poll fails at once against the frozen
	// proxy, which answers nothing.
	pgPool = postgresPoolCreate({
		connectTimeoutMs: 250,
		databaseUrl: proxy.url,
		max: 5,
		queryTimeoutMs: 250,
	});
	queue = await queueCreate({
		now: () => clockAt ?? Date.now(),
		pgPool,
		role: "worker",
	});
});

afterEach(() => {
	clockAt = undefined;
});

afterAll(async () => {
	await queue.close();
	await pgPool.end();
	await proxy.close();
});

describe("a Postgres failover longer than the liveness window", () => {
	it("keeps the worker alive while its polls fail, and Events flow again after it with no restart", async () => {
		using _error = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "error",
		});
		const boss = bossGet(queue);
		const handled: string[] = [];
		await queueEventsCreate(queue).consumersStart([
			queueConsumerCreate({
				eventName: "foo.created",
				queueName: "search.foo-created",
				run: async (event) => {
					handled.push(event.fooId);
					return ok(undefined);
				},
				schema: z.object({ fooId: z.string() }),
			}),
		]);
		const send = (fooId: string) =>
			boss.send(
				"search.foo-created.ordered",
				{ fooId },
				{ singletonKey: fooId },
			);
		await send("foo_before");
		await queueWaitFor(() => expect(handled).toEqual(["foo_before"]), {
			interval: 100,
			wake: boss,
		});
		const stamps = (key: "lastErrorOn" | "lastFetchedOn"): number =>
			Math.max(...boss.getWipData().map((wip) => wip[key] ?? 0));

		proxy.freeze();
		const frozenAt = Date.now();
		// Polls fail within the pool's query timeout; a poll under way may still have landed.
		await queueWaitFor(
			() => expect(stamps("lastErrorOn")).toBeGreaterThan(frozenAt),
			{ interval: 100, wake: boss },
		);
		const alive = new Set<boolean>();
		// The liveness window is a minute of the clock: move the clock on in steps, and let a
		// failing poll stamp the heartbeat at each, instead of waiting a minute out.
		const base = Date.now();
		for (const offset of [0, 30_000, 65_000]) {
			clockAt = base + offset;
			await queueWaitFor(
				() =>
					expect(stamps("lastErrorOn")).toBeGreaterThanOrEqual(base + offset),
				{ interval: 100, wake: boss },
			);
			alive.add(queue.isAlive());
		}

		// No poll has completed for longer than the window, and polls are still failing.
		const end = base + 65_000;
		expect(end - stamps("lastFetchedOn")).toBeGreaterThan(60_000);
		expect(stamps("lastErrorOn")).toBeGreaterThanOrEqual(end);
		expect([...alive]).toEqual([true]);
		expect(queue.isAlive()).toBe(true);
		clockAt = undefined;

		proxy.unfreeze();
		await queueWaitFor(
			async () => expect(await send("foo_after")).toBeTruthy(),
			{ interval: 250 },
		);
		await queueWaitFor(
			() => expect(handled).toEqual(["foo_before", "foo_after"]),
			{ interval: 100, wake: boss },
		);
		expect(queue.isAlive()).toBe(true);
	});
});
