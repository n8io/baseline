import {
	type PostgresDatabase,
	postgresKeysetCreate,
} from "@n8io/baseline-postgres";
import { and, count, eq } from "drizzle-orm";
import { cursorDecode, cursorEncode } from "../../../../cursor.ts";
import type { BarRepository } from "../../domain/repositories.ts";
import { bar } from "./bar-table.ts";

// A nested Drizzle transaction is a compile error: fooTransaction owns the transaction.
type BarDatabase = Omit<PostgresDatabase, "transaction">;

export const barRepositoryPostgresCreate = (
	db: BarDatabase,
): BarRepository => ({
	countByFooId: async (fooId) => {
		const [counted] = await db
			.select({ total: count() })
			.from(bar)
			.where(eq(bar.fooId, fooId));
		return counted?.total ?? 0;
	},
	deleteByFooId: async (fooId) => {
		const deleted = await db
			.delete(bar)
			.where(eq(bar.fooId, fooId))
			.returning({ id: bar.id });
		return deleted.length;
	},
	insert: async (value) => {
		await db.insert(bar).values(value);
	},
	list: async ({ cursor, fooId, limit }) => {
		// A cursor that does not read as a bar cursor is none: the first page.
		const after = cursor
			? cursorDecode({ cursor, kinds: ["date"], prefix: "bar" })
			: null;
		const keyset = postgresKeysetCreate({
			after,
			idColumn: bar.id,
			sorts: [{ column: bar.createdAt, descending: false, kind: "date" }],
		});
		const rows = await db
			.select()
			.from(bar)
			.where(and(eq(bar.fooId, fooId), keyset.where))
			.orderBy(...keyset.orderBy)
			.limit(limit + 1);
		const items = rows.slice(0, limit);
		const last = items.at(-1);
		return {
			items,
			nextCursor:
				rows.length > limit && last
					? cursorEncode({
							id: last.id,
							kinds: ["date"],
							values: [last.createdAt.toISOString()],
						})
					: null,
		};
	},
});
