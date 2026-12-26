import {
	type PostgresDatabase,
	postgresErrorIsUniqueViolation,
	postgresKeysetCreate,
} from "@n8io/baseline-postgres";
import { err, ok } from "@n8io/baseline-result";
import { and, count, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
	type CursorKind,
	cursorDecode,
	cursorEncode,
} from "../../../../cursor.ts";
import { sortListParse } from "../../../../sort-list.ts";
import { FooNameTakenError, FooNotFoundError } from "../../domain/errors.ts";
import {
	type Foo,
	type FooSortField,
	fooSortFields,
} from "../../domain/foo.ts";
import type { FooRepository } from "../../domain/repositories.ts";
import { foo } from "./foo-table.ts";

// A nested Drizzle transaction is a compile error: fooTransaction owns the transaction.
type FooDatabase = Omit<PostgresDatabase, "transaction">;

const fooFromRow = (row: typeof foo.$inferSelect): Foo => ({
	archivedAt: row.archivedAt,
	createdAt: row.createdAt,
	createdBy: row.createdBy,
	id: row.id,
	name: row.name,
	updatedAt: row.updatedAt,
});

// What a sort field is in Postgres: its column, how it compares, and where a row holds the value
// its cursor carries. The one place a sort field becomes SQL: a sort is looked up here, never
// written into a query.
const fooSortColumns: Record<
	FooSortField,
	{
		column: AnyPgColumn;
		kind: CursorKind;
		value: (foo: Foo) => number | string;
	}
> = {
	createdAt: {
		column: foo.createdAt,
		kind: "date",
		value: (row) => row.createdAt.toISOString(),
	},
	name: { column: foo.name, kind: "text", value: (row) => row.name },
	updatedAt: {
		column: foo.updatedAt,
		kind: "date",
		value: (row) => row.updatedAt.toISOString(),
	},
};

export const fooRepositoryPostgresCreate = (
	db: FooDatabase,
): FooRepository => ({
	// model-create-start: schedule
	archiveStale: async ({ before, limit, now }) => {
		const archived = await db
			.update(foo)
			.set({ archivedAt: now })
			.where(
				and(
					// Again outside the subquery: a row another run archived, or an update made fresh, while this one waited on its
					// lock is skipped.
					isNull(foo.archivedAt),
					lt(foo.updatedAt, before),
					inArray(
						foo.id,
						db
							.select({ id: foo.id })
							.from(foo)
							.where(and(isNull(foo.archivedAt), lt(foo.updatedAt, before)))
							.limit(limit),
					),
				),
			)
			.returning({ id: foo.id });
		return archived.map((row) => row.id);
	},
	// model-create-end: schedule
	delete: async (id) => {
		const deleted = await db
			.delete(foo)
			.where(eq(foo.id, id))
			.returning({ id: foo.id });
		return deleted.length > 0 ? ok(undefined) : err(new FooNotFoundError(id));
	},
	findById: async (id) => {
		const [row] = await db.select().from(foo).where(eq(foo.id, id));
		return row && fooFromRow(row);
	},
	findByIdForUpdate: async (id) => {
		const [row] = await db
			.select()
			.from(foo)
			.where(eq(foo.id, id))
			.for("update");
		return row && fooFromRow(row);
	},
	insert: async (value) => {
		try {
			const [row] = await db.insert(foo).values(value).returning();
			if (!row) throw new Error(`Foo ${value.id} was not inserted`);
			return ok(fooFromRow(row));
		} catch (error) {
			if (postgresErrorIsUniqueViolation(error, "foo_name_key")) {
				return err(new FooNameTakenError(value.name));
			}
			throw error;
		}
	},
	list: async (input) => {
		const sorts = input.sort.map((value) => {
			const { descending, field } = sortListParse(value, fooSortFields);
			return { ...fooSortColumns[field], descending };
		});
		const kinds = sorts.map(({ kind }) => kind);
		const matching = and(
			input.archived ? isNotNull(foo.archivedAt) : isNull(foo.archivedAt),
			input.createdBy === null ? undefined : eq(foo.createdBy, input.createdBy),
		);
		// A cursor from other sorts reads as none: the first page.
		const after = input.cursor
			? cursorDecode({
					cursor: input.cursor,
					kinds,
					prefix: "foo",
					sort: input.sort,
				})
			: null;
		const keyset = postgresKeysetCreate({
			after,
			idColumn: foo.id,
			sorts: sorts.map(({ column, descending, kind }) => ({
				column,
				descending,
				kind,
			})),
		});

		const rows = await db
			.select()
			.from(foo)
			.where(and(matching, keyset.where))
			.orderBy(...keyset.orderBy)
			.limit(input.limit + 1);
		const page = rows.slice(0, input.limit).map(fooFromRow);
		const last = page.at(-1);
		const nextCursor =
			rows.length > input.limit && last
				? cursorEncode({
						id: last.id,
						kinds,
						sort: input.sort,
						values: sorts.map(({ value }) => value(last)),
					})
				: null;
		if (!input.count) return { items: page, nextCursor };
		const [counted] = await db
			.select({ total: count() })
			.from(foo)
			.where(matching);
		return { items: page, nextCursor, total: counted?.total ?? 0 };
	},
	update: async (value) => {
		try {
			const [row] = await db
				.update(foo)
				.set(value)
				.where(eq(foo.id, value.id))
				.returning();
			// Deleted since it was read.
			if (!row) return err(new FooNotFoundError(value.id));
			return ok(fooFromRow(row));
		} catch (error) {
			if (postgresErrorIsUniqueViolation(error, "foo_name_key")) {
				return err(new FooNameTakenError(value.name));
			}
			throw error;
		}
	},
});
