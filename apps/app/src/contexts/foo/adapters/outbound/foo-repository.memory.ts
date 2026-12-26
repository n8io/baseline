import type { Id } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import {
	type CursorMemorySort,
	cursorDecode,
	cursorMemoryPage,
} from "../../../../cursor.ts";
import { sortListParse } from "../../../../sort-list.ts";
import { FooNameTakenError, FooNotFoundError } from "../../domain/errors.ts";
import {
	type Foo,
	type FooListQuery,
	type FooSortField,
	fooSortFields,
} from "../../domain/foo.ts";
import type { FooRepository } from "../../domain/repositories.ts";

// What a sort field is in memory: how it compares and where a foo holds it, as in Postgres.
const fooSortValues: Record<
	FooSortField,
	Pick<CursorMemorySort<Foo>, "kind" | "value">
> = {
	createdAt: { kind: "date", value: (foo) => foo.createdAt.toISOString() },
	name: { kind: "text", value: (foo) => foo.name },
	updatedAt: { kind: "date", value: (foo) => foo.updatedAt.toISOString() },
};

// Like Postgres: the unique index on name, and copies in and out so no caller shares a row.
export const fooRepositoryMemoryCreate = (state: {
	foos: Map<Id<"foo">, Foo>;
}): FooRepository => {
	const nameTaken = (foo: Foo): boolean =>
		[...state.foos.values()].some(
			(other) => other.name === foo.name && other.id !== foo.id,
		);

	const findById = async (id: Id<"foo">): Promise<Foo | undefined> => {
		const foo = state.foos.get(id);
		return foo && structuredClone(foo);
	};

	return {
		// model-create-start: schedule
		archiveStale: async ({ before, limit, now }) => {
			const stale = [...state.foos.values()]
				.filter((foo) => foo.archivedAt === null && foo.updatedAt < before)
				.slice(0, limit);
			for (const foo of stale) {
				state.foos.set(foo.id, { ...foo, archivedAt: new Date(now) });
			}
			return stale.map((foo) => foo.id);
		},
		// model-create-end: schedule
		delete: async (id) =>
			state.foos.delete(id) ? ok(undefined) : err(new FooNotFoundError(id)),
		findById,
		// Memory transactions run one at a time, so the plain read already holds the row.
		findByIdForUpdate: findById,
		insert: async (foo) => {
			if (state.foos.has(foo.id)) {
				throw new Error(`Foo ${foo.id} already exists`);
			}
			if (nameTaken(foo)) return err(new FooNameTakenError(foo.name));
			state.foos.set(foo.id, structuredClone(foo));
			return ok(structuredClone(foo));
		},
		list: async (input: FooListQuery) => {
			const sorts = input.sort.map((value): CursorMemorySort<Foo> => {
				const { descending, field } = sortListParse(value, fooSortFields);
				return { ...fooSortValues[field], descending };
			});
			const after = input.cursor
				? cursorDecode({
						cursor: input.cursor,
						kinds: sorts.map(({ kind }) => kind),
						prefix: "foo",
						sort: input.sort,
					})
				: null;
			const matching = [...state.foos.values()].filter(
				(foo) =>
					(foo.archivedAt !== null) === input.archived &&
					(input.createdBy === null || foo.createdBy === input.createdBy),
			);
			const page = cursorMemoryPage({
				after,
				items: matching,
				limit: input.limit,
				sort: input.sort,
				sorts,
			});
			const items = page.items.map((foo) => structuredClone(foo));
			return input.count
				? { items, nextCursor: page.nextCursor, total: matching.length }
				: { items, nextCursor: page.nextCursor };
		},
		update: async (foo) => {
			if (!state.foos.has(foo.id)) return err(new FooNotFoundError(foo.id));
			if (nameTaken(foo)) return err(new FooNameTakenError(foo.name));
			state.foos.set(foo.id, structuredClone(foo));
			return ok(structuredClone(foo));
		},
	};
};
