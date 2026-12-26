import { describe, expect, it } from "vitest";
import { cursorTestPagesCheck } from "../../../../cursor-test-pages-check.ts";
import type { FooPorts } from "../../application/ports.ts";
import {
	type Foo,
	FooListInput,
	type FooListQuery,
	fooSortFields,
} from "../../domain/foo.ts";
import {
	fooRepositoryTestListHostile,
	fooRepositoryTestListOrders,
	fooRepositoryTestListTied,
	fooRepositoryTestListValues,
} from "./foo-repository-test-list.ts";

type ListPorts = Pick<FooPorts, "fooReadRepository" | "fooTransaction">;

// The list cases of the repository contract (foo-repository.contract.ts), which runs them.
export const fooRepositoryListContract = ({
	build,
	create,
	insert,
}: {
	build: (overrides: Partial<Foo>) => Foo;
	create: () => Promise<ListPorts>;
	insert: (ports: ListPorts, foo: Foo) => Promise<void>;
}): void => {
	// Everyone's foos, unless the input names an owner.
	const listQuery = ({
		createdBy = null,
		...input
	}: Record<string, unknown> & {
		createdBy?: string | null;
	} = {}): FooListQuery => ({ ...FooListInput.parse(input), createdBy });

	describe("list", () => {
		const day = (n: number): Date => new Date(Date.UTC(2026, 0, n, 0, 0, 0, 0));
		const seed = async (ports: ListPorts): Promise<readonly Foo[]> => {
			const foos = ["Delta", "Alpha", "Charlie", "Bravo", "Echo"].map(
				(name, index) => build({ createdAt: day(index + 1), name }),
			);
			for (const foo of foos) await insert(ports, foo);
			await insert(
				ports,
				build({ archivedAt: day(9), createdAt: day(9), name: "Old" }),
			);
			return foos;
		};
		const names = (items: readonly Foo[]) => items.map((foo) => foo.name);

		const tied = async (ports: ListPorts): Promise<readonly Foo[]> => {
			const foos = fooRepositoryTestListTied.map((row) => build(row));
			for (const foo of foos) await insert(ports, foo);
			await insert(ports, build({ archivedAt: day(9), name: "Old" }));
			return foos;
		};

		it("pages every single sort to the end, ties by id", async () => {
			const ports = await create();
			const foos = await tied(ports);
			await cursorTestPagesCheck({
				items: foos,
				list: (input) => ports.fooReadRepository.list(listQuery(input)),
				sorts: fooSortFields.flatMap((field) => [[field], [`-${field}`]]),
				sortValues: fooRepositoryTestListValues,
			});
		});

		it("pages sorts of two and three fields, mixed directions included, to the end", async () => {
			const ports = await create();
			const foos = await tied(ports);
			await cursorTestPagesCheck({
				items: foos,
				list: (input) => ports.fooReadRepository.list(listQuery(input)),
				sorts: fooRepositoryTestListOrders,
				sortValues: fooRepositoryTestListValues,
			});
		});

		it("reads a cursor from other sorts, or a mangled one, as the first page", async () => {
			const ports = await create();
			await seed(ports);
			const page = (sort: string[], cursor?: string) =>
				ports.fooReadRepository.list(listQuery({ cursor, limit: 2, sort }));
			// Only the sorts that wrote a cursor read it; any others show their first page.
			const sorts = [
				["-name"],
				["name"],
				["createdAt"],
				["-createdAt"],
				["updatedAt"],
				["-name", "createdAt"],
				["-name", "updatedAt"],
				["createdAt", "-name"],
			];
			for (const from of sorts) {
				const written = (await page(from)).nextCursor ?? "";
				expect(written).not.toBe("");
				for (const to of sorts) {
					const first = names((await page(to)).items);
					const read = names((await page(to, written)).items);
					if (from === to) expect(read, `${from}`).not.toEqual(first);
					else expect(read, `${from} read as ${to}`).toEqual(first);
				}
			}
			expect(names((await page(["createdAt"], "nonsense")).items)).toEqual(
				names((await page(["createdAt"])).items),
			);
		});

		// A cursor is input from outside: whatever it holds, the answer is the first page, never an error.
		it("reads a hostile cursor as the first page", async () => {
			const ports = await create();
			await seed(ports);
			const page = (cursor?: string) =>
				ports.fooReadRepository.list(
					listQuery({
						cursor,
						limit: 2,
						sort: ["name", "-createdAt"],
					}),
				);
			const first = names((await page()).items);
			const id = (await page()).items[0]?.id;

			for (const cursor of fooRepositoryTestListHostile(id)) {
				expect(names((await page(cursor)).items), cursor).toEqual(first);
			}
		});

		it("sorts descending and counts on request", async () => {
			const ports = await create();
			await seed(ports);
			const byName = await ports.fooReadRepository.list(
				listQuery({ count: true, limit: 3, sort: ["-name"] }),
			);
			expect(names(byName.items)).toEqual(["Echo", "Delta", "Charlie"]);
			expect(byName.total).toBe(5);
			const newest = await ports.fooReadRepository.list(
				listQuery({ limit: 5 }),
			);
			expect(names(newest.items)).toEqual([
				"Echo",
				"Bravo",
				"Charlie",
				"Alpha",
				"Delta",
			]);
			expect(newest.nextCursor).toBeNull();
		});

		it("lists archived foos only when asked", async () => {
			const ports = await create();
			await seed(ports);
			const archived = await ports.fooReadRepository.list(
				listQuery({ archived: true, count: true }),
			);
			expect(names(archived.items)).toEqual(["Old"]);
			expect(archived.total).toBe(1);
		});

		it("lists and counts only one owner's foos when asked, over every page", async () => {
			const ports = await create();
			await seed(ports);
			for (const [index, name] of ["Mine 1", "Mine 2", "Mine 3"].entries()) {
				await insert(
					ports,
					build({ createdAt: day(index), createdBy: "user-2", name }),
				);
			}
			const page = (cursor?: string) =>
				ports.fooReadRepository.list(
					listQuery({
						count: true,
						createdBy: "user-2",
						cursor,
						limit: 2,
						sort: ["name"],
					}),
				);
			const first = await page();
			const second = await page(first.nextCursor ?? "");

			expect(names(first.items)).toEqual(["Mine 1", "Mine 2"]);
			expect(first.total).toBe(3);
			expect(names(second.items)).toEqual(["Mine 3"]);
			expect(second.nextCursor).toBeNull();
		});
	});
};
