import { idCreate, idToUuid } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { cursorEncode } from "../../../../cursor.ts";
import { cursorTestPagesCheck } from "../../../../cursor-test-pages-check.ts";
import type { FooTransaction } from "../../application/ports.ts";
import { type Bar, BarListInput } from "../../domain/bar.ts";
import type { BarReadRepository } from "../../domain/repositories.ts";

export type BarRepositoryContractPorts = {
	barReadRepository: BarReadRepository;
	fooTransaction: FooTransaction;
};

const barBuild = (overrides: Partial<Bar> = {}): Bar => ({
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	createdBy: "user-1",
	fooId: idCreate("foo"),
	id: idCreate("bar"),
	text: "a note",
	...overrides,
});

// Runs against every BarRepository adapter: memory in unit tests, Postgres in the Postgres tests.
// Each test uses its own fooId, so `create` may hand out ports that hold earlier tests' rows.
export const barRepositoryContract = (
	create: () => Promise<BarRepositoryContractPorts>,
): void => {
	const insert = async (
		{ fooTransaction }: BarRepositoryContractPorts,
		bars: Bar[],
	): Promise<void> => {
		await fooTransaction(async ({ barRepository }) => {
			for (const bar of bars) await barRepository.insert(bar);
			return ok(undefined);
		});
	};

	const list = (
		{ barReadRepository }: BarRepositoryContractPorts,
		input: { cursor?: string | undefined; fooId: Bar["fooId"]; limit?: number },
	) => barReadRepository.list(BarListInput.parse(input));

	describe("BarRepository", () => {
		it("lists a foo's bars oldest first, and no other foo's", async () => {
			const ports = await create();
			const fooId = idCreate("foo");
			const later = barBuild({
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				fooId,
			});
			const earlier = barBuild({ fooId });
			await insert(ports, [later, earlier, barBuild()]);

			expect((await list(ports, { fooId })).items).toEqual([earlier, later]);
		});

		it("lists bars made at the same time by id, as Postgres orders the uuid", async () => {
			const ports = await create();
			const fooId = idCreate("foo");
			const byId = [
				barBuild({ fooId }),
				barBuild({ fooId }),
				barBuild({ fooId }),
			].toSorted((a, b) => (idToUuid(a.id) < idToUuid(b.id) ? -1 : 1));
			// Inserted last id first, so insertion order cannot pass for id order.
			await insert(ports, byId.toReversed());

			expect((await list(ports, { fooId })).items).toEqual(byId);
		});

		it("pages a foo's bars with a cursor, each once, ties by id", async () => {
			const ports = await create();
			const fooId = idCreate("foo");
			const day = (n: number) => new Date(Date.UTC(2026, 0, n));
			// Ties on createdAt, so the id tie-break counts.
			const bars = [1, 1, 2, 2, 2, 3, 4].map((n) =>
				barBuild({ createdAt: day(n), fooId }),
			);
			await insert(ports, [...bars, barBuild()]);

			await cursorTestPagesCheck({
				items: bars,
				list: ({ cursor, limit }) => list(ports, { cursor, fooId, limit }),
				sorts: [["createdAt"]],
				sortValues: { createdAt: (bar) => bar.createdAt.toISOString() },
			});
		});

		it("reads a cursor that is mangled or from another model as the first page", async () => {
			const ports = await create();
			const fooId = idCreate("foo");
			const bars = [barBuild({ fooId }), barBuild({ fooId })];
			await insert(ports, bars);
			const foreign = cursorEncode({
				id: idCreate("foo"),
				kinds: ["date"],
				values: ["2026-01-01T00:00:00.000Z"],
			});

			for (const cursor of ["mangled", foreign]) {
				expect((await list(ports, { cursor, fooId })).items).toHaveLength(2);
			}
		});

		it("counts a foo's bars, and no other foo's", async () => {
			const ports = await create();
			const fooId = idCreate("foo");
			await insert(ports, [
				barBuild({ fooId }),
				barBuild({ fooId }),
				barBuild(),
			]);

			const counted = await ports.fooTransaction(async ({ barRepository }) =>
				ok([
					await barRepository.countByFooId(fooId),
					await barRepository.countByFooId(idCreate("foo")),
				]),
			);

			expect(counted).toEqual(ok([2, 0]));
		});

		it("deletes a foo's bars and says how many", async () => {
			const ports = await create();
			const fooId = idCreate("foo");
			const other = barBuild();
			await insert(ports, [barBuild({ fooId }), barBuild({ fooId }), other]);

			const deleted = await ports.fooTransaction(async ({ barRepository }) =>
				ok(await barRepository.deleteByFooId(fooId)),
			);

			expect(deleted).toEqual(ok(2));
			expect((await list(ports, { fooId })).items).toEqual([]);
			expect((await list(ports, { fooId: other.fooId })).items).toEqual([
				other,
			]);
		});

		it("rolls an insert back with the transaction", async () => {
			const ports = await create();
			const bar = barBuild();

			const result = await ports.fooTransaction(async ({ barRepository }) => {
				await barRepository.insert(bar);
				return err("stop");
			});

			expect(result).toEqual(err("stop"));
			expect((await list(ports, { fooId: bar.fooId })).items).toEqual([]);
		});
	});
};
