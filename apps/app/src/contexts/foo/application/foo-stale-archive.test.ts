import type { Actor } from "@n8io/baseline-authn";
import { type Id, idCreate } from "@n8io/baseline-id";
import { describe, expect, it } from "vitest";
import { clockMemoryCreate } from "../../../clock.ts";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { fooPortsMemoryCreate } from "../adapters/outbound/foo-ports.memory.ts";
import { fooInputNth } from "../testing/foo-input.ts";
import { fooStaleArchive, fooStaleArchiveBatch } from "./foo-stale-archive.ts";
import type { FooTransaction } from "./ports.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const system: Actor = { id: "system", kind: "client", scopes: [] };
const now = new Date("2026-06-01T00:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const connections = await connectionsOpen({ role: "publisher" });

const setup = () => {
	const clock = clockMemoryCreate(now);
	const { useCases } = contextsCreate({ ...connections, clock }).fooContext;
	// A foo last changed at `at`.
	let created = 0;
	const fooAt = async (at: Date) => {
		clock.set(at);
		created += 1;
		const result = await useCases.fooCreate(owner, fooInputNth(created));
		if (!result.ok) throw result.error;
		return result.value;
	};
	const archivedAt = async (fooId: Id<"foo">) => {
		const got = await useCases.fooGet(owner, { fooId });
		if (!got.ok) throw got.error;
		return got.value.archivedAt;
	};
	return { archivedAt, clock, fooAt, useCases };
};

describe("fooStaleArchive", () => {
	it("archives only unarchived foos older than 30 days and returns the count", async () => {
		const { archivedAt, clock, fooAt, useCases } = setup();
		// Archived 10 days ago, when it was already 50 days old.
		const done = await fooAt(daysAgo(60));
		clock.set(daysAgo(10));
		expect(await useCases.fooStaleArchive(system)).toEqual({
			ok: true,
			value: 1,
		});
		const old = await fooAt(daysAgo(31));
		const older = await fooAt(daysAgo(90));
		const fresh = await fooAt(daysAgo(29));
		const boundary = await fooAt(daysAgo(30));
		clock.set(now);

		const result = await useCases.fooStaleArchive(system);

		expect(result).toEqual({ ok: true, value: 2 });
		expect(await archivedAt(old.id)).toEqual(now);
		expect(await archivedAt(older.id)).toEqual(now);
		expect(await archivedAt(fresh.id)).toBeNull();
		expect(await archivedAt(boundary.id)).toBeNull();
		expect(await archivedAt(done.id)).toEqual(daysAgo(10));
	});

	it("returns 0 when nothing is stale", async () => {
		const { useCases } = setup();

		expect(await useCases.fooStaleArchive(system)).toEqual({
			ok: true,
			value: 0,
		});
	});
});

describe("fooStaleArchive in batches", () => {
	// Foos go straight into the committed state: thousands of creates would test the clone.
	const run = async (count: number) => {
		const { clock, ports, state } = fooPortsMemoryCreate();
		clock.set(now);
		for (let n = 0; n < count; n += 1) {
			const id = idCreate("foo");
			state.foos.set(id, {
				archivedAt: null,
				createdAt: daysAgo(60),
				createdBy: owner.id,
				id,
				...fooInputNth(n),
				updatedAt: daysAgo(60),
			});
		}
		let transactions = 0;
		const fooTransaction: FooTransaction = (...args) => {
			transactions += 1;
			return ports.fooTransaction(...args);
		};
		const result = await fooStaleArchive({ ...ports, fooTransaction })(system);
		const unarchived = [...state.foos.values()].filter(
			(foo) => foo.archivedAt === null,
		).length;
		return { result, transactions, unarchived };
	};

	it("archives a backlog over several batches, each its own transaction", async () => {
		const total = fooStaleArchiveBatch * 2 + 20;

		const { result, transactions, unarchived } = await run(total);

		expect(result).toEqual({ ok: true, value: total });
		expect(unarchived).toBe(0);
		expect(transactions).toBe(3);
	});

	it("ends with an empty batch when the backlog is a whole number of batches", async () => {
		const { result, transactions, unarchived } =
			await run(fooStaleArchiveBatch);

		expect(result).toEqual({ ok: true, value: fooStaleArchiveBatch });
		expect(unarchived).toBe(0);
		expect(transactions).toBe(2);
	});
});
