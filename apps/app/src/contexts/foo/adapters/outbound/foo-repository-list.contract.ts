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
	fooRepositoryTestListHostileName,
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
			const foos = [1, 2, 3, 4, 5].map((n) => build({ createdAt: day(n) }));
			for (const foo of foos) await insert(ports, foo);
			await insert(ports, build({ archivedAt: day(9), createdAt: day(9) }));
			return foos;
		};
		const ids = (items: readonly Foo[]) => items.map((foo) => foo.id);

		const tied = async (ports: ListPorts): Promise<readonly Foo[]> => {
			const foos = fooRepositoryTestListTied.map((row) => build(row));
			for (const foo of foos) await insert(ports, foo);
			await insert(ports, build({ archivedAt: day(9) }));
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
				["createdAt"],
				["-createdAt"],
				["-createdAt", "updatedAt"],
				["-createdAt", "-updatedAt"],
				// model-create-start: name
				["-name"],
				["name"],
				["-name", "createdAt"],
				["-name", "updatedAt"],
				["createdAt", "-name"],
				// model-create-end: name
			];
			for (const from of sorts) {
				const written = (await page(from)).nextCursor ?? "";
				expect(written).not.toBe("");
				for (const to of sorts) {
					const first = ids((await page(to)).items);
					const read = ids((await page(to, written)).items);
					if (from === to) expect(read, `${from}`).not.toEqual(first);
					else expect(read, `${from} read as ${to}`).toEqual(first);
				}
			}
			expect(ids((await page(["createdAt"], "nonsense")).items)).toEqual(
				ids((await page(["createdAt"])).items),
			);
		});

		// A cursor is input from outside: whatever it holds, the answer is the first page, never an error.
		it("reads a hostile cursor as the first page", async () => {
			const ports = await create();
			await seed(ports);
			const firstPageExpect = async (
				sort: string[],
				hostile: (id: string | undefined) => string[],
			) => {
				const page = (cursor?: string) =>
					ports.fooReadRepository.list(listQuery({ cursor, limit: 2, sort }));
				const { items } = await page();
				for (const cursor of hostile(items[0]?.id)) {
					expect(ids((await page(cursor)).items), cursor).toEqual(ids(items));
				}
			};

			await firstPageExpect(
				["updatedAt", "-createdAt"],
				fooRepositoryTestListHostile,
			);
			// model-create-start: name
			await firstPageExpect(
				["name", "-createdAt"],
				fooRepositoryTestListHostileName,
			);
			// model-create-end: name
		});

		it("sorts both ways, newest first by default, and counts on request", async () => {
			const ports = await create();
			const foos = await seed(ports);
			const oldest = await ports.fooReadRepository.list(
				listQuery({ count: true, limit: 3, sort: ["createdAt"] }),
			);
			expect(ids(oldest.items)).toEqual(ids(foos).slice(0, 3));
			expect(oldest.total).toBe(5);
			const newest = await ports.fooReadRepository.list(
				listQuery({ limit: 5 }),
			);
			expect(ids(newest.items)).toEqual(ids(foos).toReversed());
			expect(newest.nextCursor).toBeNull();
		});

		it("lists archived foos only when asked", async () => {
			const ports = await create();
			await seed(ports);
			const archived = await ports.fooReadRepository.list(
				listQuery({ archived: true, count: true }),
			);
			expect(archived.items.map((foo) => foo.archivedAt)).toEqual([day(9)]);
			expect(archived.total).toBe(1);
		});

		it("lists and counts only one owner's foos when asked, over every page", async () => {
			const ports = await create();
			await seed(ports);
			const mine = [1, 2, 3].map((n) =>
				build({ createdAt: day(n), createdBy: "user-2" }),
			);
			for (const foo of mine) await insert(ports, foo);
			const page = (cursor?: string) =>
				ports.fooReadRepository.list(
					listQuery({
						count: true,
						createdBy: "user-2",
						cursor,
						limit: 2,
						sort: ["createdAt"],
					}),
				);
			const first = await page();
			const second = await page(first.nextCursor ?? "");

			expect(ids(first.items)).toEqual(ids(mine).slice(0, 2));
			expect(first.total).toBe(3);
			expect(ids(second.items)).toEqual(ids(mine).slice(2));
			expect(second.nextCursor).toBeNull();
		});
	});
};
