import type { Actor } from "@n8io/baseline-authn";
import { type CacheStore, cacheStoreMemoryCreate } from "@n8io/baseline-cache";
import { queueTestConsumerRun } from "@n8io/baseline-queue/testing";
import { err } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { type Clock, clockMemoryCreate } from "../../../clock.ts";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { fooCacheHandlersCreate } from "../adapters/inbound/foo-cache-handlers.ts";
import { fooCacheCreate } from "../adapters/outbound/foo-cache.ts";
import { fooPortsMemoryCreate } from "../adapters/outbound/foo-ports.memory.ts";
import { FooNotFoundError } from "../domain/errors.ts";
import { fooInput, fooInputOther } from "../testing/foo-input.ts";
import { fooUseCasesCreate } from "./foo-use-cases.ts";

// The read-through in fooGet and the clears the cache's Event handlers make after a change; the
// cache piece owns this file.
const actor: Actor = { id: "u1", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

// The context on a memory cache store that counts the gets it answers and the sets it is given.
const setup = async ({ clock }: { clock?: Clock | null } = {}) => {
	// The store's own clock, moved by hand to end the block an invalidate puts on fills.
	const storeClock = { at: 0 };
	const store = cacheStoreMemoryCreate({ now: () => storeClock.at });
	const counts = { hits: 0, sets: 0 };
	const cacheStore: CacheStore = {
		get: async (key) => {
			const json = await store.get(key);
			if (json !== undefined) counts.hits++;
			return json;
		},
		set: (entry) => store.set(entry),
		setIfAbsent: (entry) => {
			counts.sets++;
			return store.setIfAbsent(entry);
		},
	};
	const memory = fooPortsMemoryCreate();
	const ports = {
		...memory.ports,
		fooCache: fooCacheCreate(cacheStore),
		fooClock: clock ?? memory.clock,
	};
	const useCases = fooUseCasesCreate(ports);
	const handlers = fooCacheHandlersCreate(useCases);
	// Runs the Events committed since the last call through their handlers, as the Worker does.
	let delivered = 0;
	const deliver = async () => {
		const events = memory.state.published.slice(delivered);
		delivered = memory.state.published.length;
		for (const { data, name } of events) {
			for (const consumer of handlers.filter((c) => c.eventName === name)) {
				await queueTestConsumerRun({ consumer, data });
			}
		}
	};
	const created = await useCases.fooCreate(actor, fooInput);
	if (!created.ok) throw created.error;
	return {
		counts,
		deliver,
		foo: created.value,
		settled: () => ports.fooCache.settled(),
		storeAdvance: (ms: number) => {
			storeClock.at += ms;
		},
		useCases,
	};
};

describe("foo cache", () => {
	it("reads the foo, then serves the second get from the cache with its dates intact", async () => {
		const { counts, foo, settled, useCases } = await setup();

		const first = await useCases.fooGet(actor, { fooId: foo.id });
		await settled();
		const second = await useCases.fooGet(actor, { fooId: foo.id });

		expect(first).toEqual({ ok: true, value: foo });
		expect(second).toEqual(first);
		expect(counts).toEqual({ hits: 1, sets: 1 });
	});

	// model-create-start: schedule
	it("serves an archived foo from the cache with its archive date intact", async () => {
		const clock = clockMemoryCreate(new Date("2020-01-01T00:00:00Z"));
		const { counts, deliver, foo, settled, storeAdvance, useCases } =
			await setup({ clock });
		clock.set(new Date("2026-06-01T00:00:00Z"));
		await useCases.fooStaleArchive(actor);
		await deliver();
		storeAdvance(5000);

		const first = await useCases.fooGet(actor, { fooId: foo.id });
		await settled();
		const second = await useCases.fooGet(actor, { fooId: foo.id });

		expect(first).toMatchObject({
			ok: true,
			value: { archivedAt: new Date("2026-06-01T00:00:00Z") },
		});
		expect(second).toEqual(first);
		// One set: the second get parsed what the first stored instead of reading and storing again.
		expect(counts.sets).toBe(1);
	});

	it("reads the archive date after the Schedule archives a foo that was already cached", async () => {
		const clock = clockMemoryCreate(new Date("2020-01-01T00:00:00Z"));
		const { deliver, foo, settled, useCases } = await setup({ clock });
		await useCases.fooGet(actor, { fooId: foo.id });
		await settled();
		clock.set(new Date("2026-06-01T00:00:00Z"));
		await useCases.fooStaleArchive(actor);
		await deliver();

		expect(await useCases.fooGet(actor, { fooId: foo.id })).toMatchObject({
			ok: true,
			value: { archivedAt: new Date("2026-06-01T00:00:00Z") },
		});
	});
	// model-create-end: schedule

	it("reads the change after an update and nothing after a delete", async () => {
		const { deliver, foo, settled, useCases } = await setup();
		await useCases.fooGet(actor, { fooId: foo.id });
		await settled();

		await useCases.fooUpdate(actor, { fooId: foo.id, ...fooInputOther });
		// The Event has committed but its handler has not run: the cache still holds the old name.
		expect(await useCases.fooGet(actor, { fooId: foo.id })).toMatchObject({
			ok: true,
			value: fooInput,
		});
		await deliver();
		expect(await useCases.fooGet(actor, { fooId: foo.id })).toMatchObject({
			ok: true,
			value: fooInputOther,
		});
		await settled();

		await useCases.fooDelete(actor, { fooId: foo.id });
		await deliver();
		expect(await useCases.fooGet(actor, { fooId: foo.id })).toEqual(
			err(expect.any(FooNotFoundError)),
		);
	});

	it("still reads, updates and deletes the foo, and its handlers still finish, when the cache store is down", async () => {
		const down = async (): Promise<never> => {
			throw new Error("Store is down");
		};
		const { handlers, useCases } = contextsCreate({
			...connections,
			cacheStore: { get: down, set: down, setIfAbsent: down },
		}).fooContext;
		const created = await useCases.fooCreate(actor, fooInput);
		if (!created.ok) throw created.error;
		const foo = created.value;
		for (const consumer of handlers.filter((c) =>
			["foo.foo-updated-cache", "foo.foo-deleted-cache"].includes(c.queueName),
		)) {
			expect(
				await queueTestConsumerRun({ consumer, data: { fooId: foo.id } }),
			).toEqual({ ok: true, value: undefined });
		}

		expect(await useCases.fooGet(actor, { fooId: foo.id })).toEqual({
			ok: true,
			value: foo,
		});
		expect(
			await useCases.fooUpdate(actor, { fooId: foo.id, ...fooInputOther }),
		).toMatchObject({ ok: true, value: fooInputOther });
		expect(await useCases.fooDelete(actor, { fooId: foo.id })).toEqual({
			ok: true,
			value: undefined,
		});
	});

	it("reads v2 after an update commits between a get's read and its fill", async () => {
		const { clock, ports, state } = fooPortsMemoryCreate();
		const useCases = fooUseCasesCreate(ports);
		const handlers = fooCacheHandlersCreate(useCases);
		const created = await useCases.fooCreate(actor, fooInput);
		if (!created.ok) throw created.error;
		const { id } = created.value;
		// The first read returns v1, then waits; the update commits while it waits.
		const open: { release?: () => void } = {};
		const gate = new Promise<void>((resolve) => {
			open.release = resolve;
		});
		const slow = fooUseCasesCreate({
			...ports,
			fooReadRepository: {
				...ports.fooReadRepository,
				findById: async (fooId) => {
					const found = await ports.fooReadRepository.findById(fooId);
					await gate;
					return found;
				},
			},
		});

		const pendingGet = slow.fooGet(actor, { fooId: id });
		clock.set(new Date(clock.now().getTime() + 1000));
		await useCases.fooUpdate(actor, { fooId: id, ...fooInputOther });
		for (const { data, name } of state.published.slice(1)) {
			for (const consumer of handlers.filter((c) => c.eventName === name)) {
				await queueTestConsumerRun({ consumer, data });
			}
		}
		open.release?.();
		await pendingGet;
		await ports.fooCache.settled();

		expect(await useCases.fooGet(actor, { fooId: id })).toMatchObject({
			ok: true,
			value: fooInputOther,
		});
	});

	it("answers a get without waiting on a store that never resolves", async () => {
		const never = () => new Promise<never>(() => undefined);
		const { useCases } = contextsCreate({
			...connections,
			cacheStore: {
				get: async () => undefined,
				set: never,
				setIfAbsent: never,
			},
		}).fooContext;
		const created = await useCases.fooCreate(actor, fooInput);
		if (!created.ok) throw created.error;

		expect(await useCases.fooGet(actor, { fooId: created.value.id })).toEqual({
			ok: true,
			value: created.value,
		});
	});
});
