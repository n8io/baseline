import { type Id, idCreate, idToUuid } from "@n8io/baseline-id";
import { count } from "drizzle-orm";
import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type PostgresDatabase,
	type PostgresKeysetKind,
	type PostgresKeysetSort,
	postgresDatabaseCreate,
	postgresIdColumnCreate,
	postgresKeysetCreate,
	postgresPoolCreate,
} from "./index.ts";

const item = pgTable("item", {
	at: timestamp({ withTimezone: true }).notNull(),
	id: postgresIdColumnCreate("item")().primaryKey(),
	name: text().notNull(),
	score: integer().notNull(),
});

type Item = typeof item.$inferSelect;

const createTable =
	"CREATE TABLE item (at timestamptz NOT NULL, id uuid PRIMARY KEY, name text NOT NULL, score integer NOT NULL)";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
// Ties on every sort column, and names whose byte order differs from a locale's.
const rows: Omit<Item, "id">[] = [
	{ at: at(3), name: "b", score: 2 },
	{ at: at(1), name: "B", score: 1 },
	{ at: at(3), name: "a", score: 2 },
	{ at: at(2), name: "A", score: 3 },
	{ at: at(1), name: "b", score: 1 },
];

const columns = {
	date: { column: item.at, value: (row: Item) => row.at.toISOString() },
	integer: { column: item.score, value: (row: Item) => row.score },
	number: { column: item.score, value: (row: Item) => row.score },
	text: { column: item.name, value: (row: Item) => row.name },
} as const;

const compare = (a: string | number, b: string | number): number =>
	typeof a === "string" && typeof b === "string"
		? Buffer.compare(Buffer.from(a), Buffer.from(b))
		: a < b
			? -1
			: a > b
				? 1
				: 0;

const insertRows = (
	db: PostgresDatabase,
	values: readonly Omit<Item, "id">[],
): Promise<Item[]> =>
	db
		.insert(item)
		.values(values.map((row) => ({ ...row, id: idCreate("item") })))
		.returning();

const hostile = "'); DROP TABLE item; --";

// The second sort runs against the first when `second` is set: a mixed page.
const hostileSorts = ({
	descending,
	second,
}: {
	descending: boolean;
	second: boolean;
}): PostgresKeysetSort[] => [
	{ column: item.name, descending, kind: "text" },
	...(second
		? [
				{
					column: item.score,
					descending: !descending,
					kind: "integer",
				} as const,
			]
		: []),
];

// The rows after the cursor, found by walking its tuple: the first part that differs decides, in
// its own direction. The id runs as the last sort does.
const hostileRowsAfter = ({
	afterId,
	descending,
	inserted,
	second,
}: {
	afterId: Id<"item">;
	descending: boolean;
	inserted: Item[];
	second: boolean;
}): Item[] => {
	const parts = (row: Item) => [
		{ a: row.name, b: hostile, descending },
		...(second ? [{ a: row.score, b: 0, descending: !descending }] : []),
		{
			a: idToUuid(row.id),
			b: idToUuid(afterId),
			descending: second ? !descending : descending,
		},
	];
	return inserted.filter((row) => {
		const differing = parts(row).find(({ a, b }) => compare(a, b) !== 0);
		return (
			differing !== undefined &&
			compare(differing.a, differing.b) > 0 !== differing.descending
		);
	});
};

// Pages two rows at a time with the keyset, from `sorts`, and gives every row it met in order.
const pagesRead = async ({
	db,
	sorts,
	valuesOf,
}: {
	db: PostgresDatabase;
	sorts: readonly PostgresKeysetSort[];
	valuesOf: readonly ((row: Item) => string | number)[];
}): Promise<Id<"item">[]> => {
	const seen: Id<"item">[] = [];
	let after: { id: string; values: (string | number)[] } | null = null;
	for (let page = 0; page < 100; page += 1) {
		const keyset = postgresKeysetCreate({ after, idColumn: item.id, sorts });
		const found = await db
			.select()
			.from(item)
			.where(keyset.where)
			.orderBy(...keyset.orderBy)
			.limit(2);
		seen.push(...found.map((row) => row.id));
		const last = found.at(-1);
		if (found.length < 2 || !last) break;
		after = { id: last.id, values: valuesOf.map((value) => value(last)) };
	}
	return seen;
};

describe("postgresKeysetCreate", () => {
	it.each(
		(["date", "integer", "number", "text"] as const).flatMap((kind) => [
			{ descending: false, kind },
			{ descending: true, kind },
		]),
	)(
		"pages $kind (descending: $descending) in byte order with the id as tie-breaker",
		async ({
			descending,
			kind,
		}: {
			descending: boolean;
			kind: PostgresKeysetKind;
		}) => {
			await using pgPool = postgresPoolCreate({
				databaseUrl: await postgresTestDatabaseCreate(),
			});
			const db = postgresDatabaseCreate(pgPool);
			await db.execute(createTable);
			const inserted = await insertRows(db, rows);
			const { column, value } = columns[kind];
			const expected = inserted
				.toSorted((a, b) => {
					const order =
						compare(value(a), value(b)) ||
						compare(idToUuid(a.id), idToUuid(b.id));
					return descending ? -order : order;
				})
				.map((row) => row.id);

			const seen = await pagesRead({
				db,
				sorts: [{ column, descending, kind }],
				valuesOf: [value],
			});

			expect(seen).toEqual(expected);
		},
	);

	it("takes the int4 edges an integer cursor allows", async () => {
		await using pgPool = postgresPoolCreate({
			databaseUrl: await postgresTestDatabaseCreate(),
		});
		const db = postgresDatabaseCreate(pgPool);
		await db.execute(createTable);
		await insertRows(db, [{ at: at(1), name: "a", score: 0 }]);
		for (const [value, descending] of [
			[2 ** 31 - 1, true],
			[-(2 ** 31), false],
		] as const) {
			const keyset = postgresKeysetCreate({
				after: { id: idCreate("item"), values: [value] },
				idColumn: item.id,
				sorts: [{ column: item.score, descending, kind: "integer" }],
			});
			const found = await db
				.select()
				.from(item)
				.where(keyset.where)
				.orderBy(...keyset.orderBy);
			expect(found.map((row) => row.score)).toEqual([0]);
		}
	});

	// Many ties, so every page edge lands inside a run of equal values. The names mix cases, which
	// a locale would order differently from bytes.
	describe("pages several sorts, mixed directions included", () => {
		const names = ["a", "B", "b", "A", "ab"];
		const manyRows = Array.from({ length: 45 }, (_, index) => ({
			at: at((index * 7) % 3),
			name: names[(index * 3) % names.length] ?? "",
			score: (index * 5) % 4,
		}));
		const fields = [
			{
				column: item.name,
				kind: "text",
				value: (row: Item) => row.name,
			},
			{
				column: item.score,
				kind: "integer",
				value: (row: Item) => row.score,
			},
			{
				column: item.at,
				kind: "date",
				value: (row: Item) => row.at.toISOString(),
			},
		] as const;
		const orders: (0 | 1 | 2)[][] = [
			[0, 1],
			[2, 0],
			[1, 2],
			[0, 1, 2],
			[2, 0, 1],
			[1, 2, 0],
		];
		const sortSets = orders.flatMap((order) =>
			Array.from({ length: 2 ** order.length }, (_, mask) => ({
				directions: order.map((_field, place) => ((mask >> place) & 1) === 1),
				order,
			})),
		);

		it("returns every row once, as one ORDER BY does, for every order of two and three fields", async () => {
			await using pgPool = postgresPoolCreate({
				databaseUrl: await postgresTestDatabaseCreate(),
			});
			const db = postgresDatabaseCreate(pgPool);
			await db.execute(createTable);
			await insertRows(db, manyRows);
			for (const { directions, order } of sortSets) {
				const picked = order.map((index, place) => ({
					field: fields[index],
					descending: directions[place] ?? false,
				}));
				const sorts = picked.map(({ descending, field }) => ({
					column: field.column,
					descending,
					kind: field.kind,
				}));
				const whole = postgresKeysetCreate({ idColumn: item.id, sorts });
				const expected = (
					await db
						.select()
						.from(item)
						.orderBy(...whole.orderBy)
				).map((row) => row.id);

				const seen = await pagesRead({
					db,
					sorts,
					valuesOf: picked.map(({ field }) => field.value),
				});

				expect(expected, `${order} ${directions}`).toHaveLength(
					manyRows.length,
				);
				expect(seen, `${order} ${directions}`).toEqual(expected);
			}
		});
	});

	describe("a hostile text cursor", () => {
		it("stays data: the table is whole and the page is the rows after that string", async () => {
			await using pgPool = postgresPoolCreate({
				databaseUrl: await postgresTestDatabaseCreate(),
			});
			const db = postgresDatabaseCreate(pgPool);
			await db.execute(createTable);
			const inserted = await insertRows(
				db,
				["", "'", "'); DROP", hostile, `${hostile}!`, "a", "Z", "\\", "%"].map(
					(name, score) => ({ at: at(score), name, score }),
				),
			);
			const afterId = idCreate("item");
			for (const descending of [false, true]) {
				for (const second of [false, true]) {
					const sorts = hostileSorts({ descending, second });
					const keyset = postgresKeysetCreate({
						after: { id: afterId, values: second ? [hostile, 0] : [hostile] },
						idColumn: item.id,
						sorts,
					});

					const found = await db
						.select()
						.from(item)
						.where(keyset.where)
						.orderBy(...keyset.orderBy);

					const after = hostileRowsAfter({
						afterId,
						descending,
						inserted,
						second,
					});
					expect(found.map((row) => row.id).toSorted()).toEqual(
						after.map((row) => row.id).toSorted(),
					);
				}
			}

			expect(await db.select({ n: count() }).from(item)).toEqual([
				{ n: inserted.length },
			]);
		});

		it("pages exactly the rows after the string, text only", async () => {
			await using pgPool = postgresPoolCreate({
				databaseUrl: await postgresTestDatabaseCreate(),
			});
			const db = postgresDatabaseCreate(pgPool);
			await db.execute(createTable);
			const inserted = await insertRows(
				db,
				["'", "'); DROP TABLE item; -", "a", "z", "Z"].map((name, score) => ({
					at: at(score),
					name,
					score,
				})),
			);
			const keyset = postgresKeysetCreate({
				after: { id: idCreate("item"), values: [hostile] },
				idColumn: item.id,
				sorts: [{ column: item.name, descending: false, kind: "text" }],
			});

			const found = await db
				.select()
				.from(item)
				.where(keyset.where)
				.orderBy(...keyset.orderBy);

			expect(found.map((row) => row.name)).toEqual(
				inserted
					.map((row) => row.name)
					.filter((name) => compare(name, hostile) >= 0)
					.toSorted(compare),
			);
		});
	});
});
