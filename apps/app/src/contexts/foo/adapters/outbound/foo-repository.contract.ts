import { idCreate } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import type {
	FooTransaction,
	FooTransactionPorts,
} from "../../application/ports.ts";
import { FooNameTakenError, FooNotFoundError } from "../../domain/errors.ts";
import type { Foo, FooCreateInput } from "../../domain/foo.ts";
import type {
	FooReadRepository,
	FooRepositoryInsertError,
} from "../../domain/repositories.ts";
import { fooRepositoryListContract } from "./foo-repository-list.contract.ts";

export type FooRepositoryContractPorts = {
	fooReadRepository: FooReadRepository;
	fooTransaction: FooTransaction;
};

// Runs against every FooRepository adapter: memory in unit tests, Postgres in the Postgres tests.
// `create` gives each test empty ports, and
// `inputNth` the nth valid input, no two the same.
export const fooRepositoryContract = (
	create: () => Promise<FooRepositoryContractPorts>,
	inputNth: (n: number) => FooCreateInput,
): void => {
	let built = 0;

	const fooBuild = (overrides: Partial<Foo> = {}): Foo => {
		built += 1;
		const now = new Date("2026-01-01T00:00:00.000Z");
		return {
			archivedAt: null,
			createdAt: now,
			createdBy: "user-1",
			id: idCreate("foo"),
			...inputNth(built),
			updatedAt: now,
			...overrides,
		};
	};

	const insert = async (
		{ fooTransaction }: FooRepositoryContractPorts,
		foo: Foo,
	): Promise<void> => {
		const result = await fooTransaction(({ fooRepository }) =>
			fooRepository.insert(foo),
		);
		expect(result).toEqual(ok(foo));
	};

	describe("transactions", () => {
		it("commits on ok", async () => {
			const ports = await create();
			const foo = fooBuild();
			await insert(ports, foo);
			expect(await ports.fooReadRepository.findById(foo.id)).toEqual(foo);
		});

		it("rolls back on err", async () => {
			const ports = await create();
			const foo = fooBuild();
			const result = await ports.fooTransaction(async ({ fooRepository }) => {
				await fooRepository.insert(foo);
				return err("stop");
			});
			expect(result).toEqual(err("stop"));
			expect(await ports.fooReadRepository.findById(foo.id)).toBeUndefined();
		});

		it("rolls back on a throw", async () => {
			const ports = await create();
			const foo = fooBuild();
			await expect(
				ports.fooTransaction(async ({ fooRepository }) => {
					await fooRepository.insert(foo);
					throw new Error("boom");
				}),
			).rejects.toThrow("boom");
			expect(await ports.fooReadRepository.findById(foo.id)).toBeUndefined();
		});

		it("refuses ports used after the transaction ended", async () => {
			const ports = await create();
			let leaked: FooTransactionPorts | undefined;
			await ports.fooTransaction(async (transactionPorts) => {
				leaked = transactionPorts;
				return ok(undefined);
			});
			await expect(async () =>
				leaked?.fooRepository.findById(idCreate("foo")),
			).rejects.toThrow("after");
			// piece-start: queue
			await expect(async () =>
				leaked?.fooEvents.publish({
					data: { fooId: idCreate("foo") },
					key: idCreate("foo"),
					name: "foo.created",
				}),
			).rejects.toThrow("after");
			// piece-end: queue
		});

		// piece-start: queue
		it("skips a repeated inbox and commits nothing", async () => {
			const ports = await create();
			const inbox = { consumer: "baz.foo-created", eventId: "event-1" };
			const first = fooBuild();
			const repeat = fooBuild();
			for (const foo of [first, repeat]) {
				// Explicit type arguments take an inbox too.
				const result = await ports.fooTransaction<
					void,
					FooRepositoryInsertError
				>(async ({ fooRepository }) => {
					const inserted = await fooRepository.insert(foo);
					return inserted.ok ? ok(undefined) : inserted;
				}, inbox);
				expect(result).toEqual(ok(undefined));
			}
			expect(await ports.fooReadRepository.findById(first.id)).toEqual(first);
			expect(await ports.fooReadRepository.findById(repeat.id)).toBeUndefined();
		});
		// piece-end: queue
	});

	// model-create-start: name
	describe("names", () => {
		it("refuses a taken name on insert and update", async () => {
			const ports = await create();
			const alpha = fooBuild({ name: "Alpha" });
			const beta = fooBuild({ name: "Beta" });
			await insert(ports, alpha);
			await insert(ports, beta);
			expect(
				await ports.fooTransaction(({ fooRepository }) =>
					fooRepository.insert(fooBuild({ name: "Alpha" })),
				),
			).toEqual(err(expect.any(FooNameTakenError)));
			expect(
				await ports.fooTransaction(({ fooRepository }) =>
					fooRepository.update({ ...beta, name: "Alpha" }),
				),
			).toEqual(err(expect.any(FooNameTakenError)));
			expect(await ports.fooReadRepository.findById(beta.id)).toEqual(beta);
		});

		it("lets one of two concurrent inserts of a name win", async () => {
			const ports = await create();
			const results = await Promise.all(
				[fooBuild({ name: "Same" }), fooBuild({ name: "Same" })].map((foo) =>
					ports.fooTransaction(({ fooRepository }) =>
						fooRepository.insert(foo),
					),
				),
			);
			expect(results.filter((result) => result.ok)).toHaveLength(1);
			expect(results.filter((result) => !result.ok)).toEqual([
				err(expect.any(FooNameTakenError)),
			]);
		});
	});
	// model-create-end: name

	it("updates and deletes", async () => {
		const ports = await create();
		const foo = fooBuild();
		await insert(ports, foo);
		const changed = { ...foo, ...inputNth(0) };
		expect(
			await ports.fooTransaction(({ fooRepository }) =>
				fooRepository.update(changed),
			),
		).toEqual(ok(changed));
		expect(await ports.fooReadRepository.findById(foo.id)).toEqual(changed);
		expect(
			await ports.fooTransaction(({ fooRepository }) =>
				fooRepository.delete(foo.id),
			),
		).toEqual(ok(undefined));
		expect(await ports.fooReadRepository.findById(foo.id)).toBeUndefined();
	});

	describe("missing rows", () => {
		it("reads a foo for update like findById", async () => {
			const ports = await create();
			const foo = fooBuild();
			await insert(ports, foo);
			expect(
				await ports.fooTransaction(async ({ fooRepository }) =>
					ok([
						await fooRepository.findByIdForUpdate(foo.id),
						await fooRepository.findByIdForUpdate(idCreate("foo")),
					]),
				),
			).toEqual(ok([foo, undefined]));
		});

		// A row deleted by a concurrent transaction since it was read looks the same.
		it("answers FooNotFoundError to an update or delete of a missing foo", async () => {
			const ports = await create();
			const missing = fooBuild();
			expect(
				await ports.fooTransaction(({ fooRepository }) =>
					fooRepository.update(missing),
				),
			).toEqual(err(new FooNotFoundError(missing.id)));
			expect(
				await ports.fooTransaction(({ fooRepository }) =>
					fooRepository.delete(missing.id),
				),
			).toEqual(err(new FooNotFoundError(missing.id)));
			expect(
				await ports.fooReadRepository.findById(missing.id),
			).toBeUndefined();
		});
	});

	fooRepositoryListContract({ build: fooBuild, create, insert });

	// model-create-start: schedule
	it("archives every unarchived foo updated before the cutoff", async () => {
		const ports = await create();
		const before = new Date("2026-02-01T00:00:00.000Z");
		const now = new Date("2026-03-03T00:00:00.000Z");
		const stale = fooBuild({ updatedAt: new Date("2026-01-31T00:00:00.000Z") });
		const fresh = fooBuild({ updatedAt: before });
		const archived = fooBuild({
			archivedAt: new Date("2026-01-15T00:00:00.000Z"),
			updatedAt: new Date("2026-01-01T00:00:00.000Z"),
		});
		for (const foo of [stale, fresh, archived]) await insert(ports, foo);
		expect(
			await ports.fooTransaction(async ({ fooRepository }) =>
				ok(await fooRepository.archiveStale({ before, limit: 10, now })),
			),
		).toEqual(ok([stale.id]));
		expect(await ports.fooReadRepository.findById(stale.id)).toEqual({
			...stale,
			archivedAt: now,
		});
		expect(await ports.fooReadRepository.findById(fresh.id)).toEqual(fresh);
		expect(await ports.fooReadRepository.findById(archived.id)).toEqual(
			archived,
		);
	});

	it("archives at most `limit` stale foos, and the rest on the next call", async () => {
		const ports = await create();
		const before = new Date("2026-02-01T00:00:00.000Z");
		const now = new Date("2026-03-03T00:00:00.000Z");
		const stale = [1, 2, 3].map(() =>
			fooBuild({ updatedAt: new Date("2026-01-31T00:00:00.000Z") }),
		);
		for (const foo of stale) await insert(ports, foo);
		const archive = () =>
			ports.fooTransaction(async ({ fooRepository }) =>
				ok(await fooRepository.archiveStale({ before, limit: 2, now })),
			);

		const first = await archive();
		const second = await archive();
		const third = await archive();

		expect([first, second, third].map((r) => r.ok && r.value.length)).toEqual([
			2, 1, 0,
		]);
		expect(
			[first, second].flatMap((r) => (r.ok ? r.value : [])).toSorted(),
		).toEqual(stale.map((foo) => foo.id).toSorted());
	});
	// model-create-end: schedule
};
