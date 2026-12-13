import type { SQL } from "drizzle-orm";
import {
	doublePrecision,
	integer,
	PgDialect,
	pgTable,
	serial,
	smallint,
	smallserial,
	text,
	timestamp,
} from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
	type PostgresKeysetKind,
	type PostgresKeysetSort,
	postgresKeysetCreate,
} from "./index.ts";

const item = pgTable("item", {
	at: timestamp({ withTimezone: true }).notNull(),
	id: text().primaryKey(),
	name: text().notNull(),
	ratio: doublePrecision().notNull(),
	rank: smallint().notNull(),
	score: integer().notNull(),
	seq: serial().notNull(),
	smallSeq: smallserial().notNull(),
});

// The SQL text and bound values a fragment renders to on Postgres.
const rendered = (fragment: SQL | undefined) => {
	if (!fragment) throw new Error("no SQL");
	const { params, sql } = new PgDialect().sqlToQuery(fragment);
	return { params, sql };
};

const sortOf = (
	kind: PostgresKeysetKind,
	column: PostgresKeysetSort["column"],
	descending = false,
): PostgresKeysetSort => ({ column, descending, kind });

const nameAsc = sortOf("text", item.name);
const scoreAsc = sortOf("integer", item.score);

const keysetOf = (
	sorts: readonly PostgresKeysetSort[],
	after?: { id: string; values: readonly (string | number)[] } | null,
) =>
	postgresKeysetCreate({
		...(after === undefined ? {} : { after }),
		idColumn: item.id,
		sorts,
	});

describe("postgresKeysetCreate", () => {
	describe("order", () => {
		it("orders text by byte order, ascending, then by id", () => {
			expect(
				keysetOf([nameAsc]).orderBy.map((order) => rendered(order).sql),
			).toEqual(['"item"."name" COLLATE "C" ASC', '"item"."id" ASC']);
		});

		it("orders a number column as it is, descending, then by id", () => {
			expect(
				keysetOf([sortOf("number", item.ratio, true)]).orderBy.map(
					(order) => rendered(order).sql,
				),
			).toEqual(['"item"."ratio" DESC', '"item"."id" DESC']);
		});

		it("orders by each sort in turn, and the id runs as the last sort does", () => {
			const dateDesc = sortOf("date", item.at, true);
			const sorts = [dateDesc, nameAsc, sortOf("integer", item.score, true)];

			expect(
				keysetOf(sorts).orderBy.map((order) => rendered(order).sql),
			).toEqual([
				'"item"."at" DESC',
				'"item"."name" COLLATE "C" ASC',
				'"item"."score" DESC',
				'"item"."id" DESC',
			]);
			expect(
				keysetOf([dateDesc, nameAsc]).orderBy.map(
					(order) => rendered(order).sql,
				)[2],
			).toBe('"item"."id" ASC');
		});

		it("gives only the order on the first page", () => {
			const keyset = keysetOf([scoreAsc]);

			expect(keyset.where).toBeUndefined();
			expect(keyset.orderBy).toHaveLength(2);
		});

		it("throws a TypeError when there is no sort", () => {
			expect(() => keysetOf([])).toThrow(
				new TypeError("postgresKeysetCreate: sorts needs at least one sort"),
			);
		});
	});

	describe("seek, every sort one way", () => {
		it.each([
			{
				descending: false,
				kind: "text",
				column: item.name,
				sql: '("item"."name" COLLATE "C", "item"."id") > ($1, $2)',
				value: "Eagles",
			},
			{
				descending: true,
				kind: "text",
				column: item.name,
				sql: '("item"."name" COLLATE "C", "item"."id") < ($1, $2)',
				value: "Eagles",
			},
			{
				descending: false,
				kind: "date",
				column: item.at,
				sql: '("item"."at", "item"."id") > ($1::timestamptz, $2)',
				value: "2026-01-01T00:00:00.000Z",
			},
			{
				descending: true,
				kind: "number",
				column: item.ratio,
				sql: '("item"."ratio", "item"."id") < ($1, $2)',
				value: 9.5,
			},
		] as const)(
			"seeks after the cursor on a $kind keyset, descending $descending",
			({ column, descending, kind, sql, value }) => {
				const { where } = keysetOf([{ column, descending, kind }], {
					id: "x",
					values: [value],
				});

				expect(rendered(where)).toEqual({ params: [value, "x"], sql });
			},
		);

		it("compares all sorts in one row value, in the direction they share", () => {
			const sorts = [
				sortOf("date", item.at, true),
				sortOf("text", item.name, true),
			];
			const { where } = keysetOf(sorts, {
				id: "x",
				values: ["2026-01-01T00:00:00.000Z", "a"],
			});

			expect(rendered(where)).toEqual({
				params: ["2026-01-01T00:00:00.000Z", "a", "x"],
				sql: '("item"."at", "item"."name" COLLATE "C", "item"."id") < ($1::timestamptz, $2, $3)',
			});
		});
	});

	describe("seek, mixed directions", () => {
		it("expands two sorts to the first column that differs", () => {
			const { where } = keysetOf([sortOf("date", item.at, true), nameAsc], {
				id: "x",
				values: ["2026-01-01T00:00:00.000Z", "a"],
			});

			expect(rendered(where)).toEqual({
				params: [
					"2026-01-01T00:00:00.000Z",
					"2026-01-01T00:00:00.000Z",
					"a",
					"2026-01-01T00:00:00.000Z",
					"a",
					"x",
				],
				sql: '(("item"."at" < $1::timestamptz) OR ("item"."at" = $2::timestamptz AND "item"."name" COLLATE "C" > $3) OR ("item"."at" = $4::timestamptz AND "item"."name" COLLATE "C" = $5 AND "item"."id" > $6))',
			});
		});

		it("expands three sorts, the id in the direction of the last", () => {
			const { where } = keysetOf(
				[
					nameAsc,
					sortOf("integer", item.score, true),
					sortOf("number", item.rank),
				],
				{ id: "x", values: ["a", 2, 3] },
			);

			expect(rendered(where)).toEqual({
				params: ["a", "a", 2, "a", 2, 3, "a", 2, 3, "x"],
				sql: '(("item"."name" COLLATE "C" > $1) OR ("item"."name" COLLATE "C" = $2 AND "item"."score" < $3) OR ("item"."name" COLLATE "C" = $4 AND "item"."score" = $5 AND "item"."rank" > $6) OR ("item"."name" COLLATE "C" = $7 AND "item"."score" = $8 AND "item"."rank" = $9 AND "item"."id" > $10))',
			});
		});

		it("seeks the id downward when the last sort is descending", () => {
			const { where } = keysetOf(
				[nameAsc, sortOf("integer", item.score, true)],
				{
					id: "x",
					values: ["a", 2],
				},
			);

			expect(rendered(where).sql).toContain('"item"."id" < $');
		});
	});

	describe("hostile values are data", () => {
		const hostile = "'); DROP TABLE item; --";

		it("binds a hostile text value and id as parameters, one way", () => {
			const { params, sql } = rendered(
				keysetOf([nameAsc], { id: hostile, values: [hostile] }).where,
			);

			expect(params).toEqual([hostile, hostile]);
			expect(sql).toBe('("item"."name" COLLATE "C", "item"."id") > ($1, $2)');
			expect(sql).not.toContain("DROP");
		});

		it("binds a hostile text value and id as parameters, mixed", () => {
			const { params, sql } = rendered(
				keysetOf([nameAsc, sortOf("integer", item.score, true)], {
					id: hostile,
					values: [hostile, 1],
				}).where,
			);

			expect(params.filter((param) => param === hostile)).toHaveLength(4);
			expect(sql).not.toMatch(/DROP|--|;|'/);
			expect(sql.match(/\$\d+/g)).toHaveLength(params.length);
		});
	});

	describe("a cursor that does not fit", () => {
		it.each([
			["number", item.ratio, "9", "a number keyset needs a finite number"],
			[
				"integer",
				item.score,
				9.5,
				"an integer keyset needs an integer from -2147483648 to 2147483647",
			],
			[
				"date",
				item.at,
				"nope",
				"a date keyset needs an ISO instant such as 2026-01-01T00:00:00.000Z",
			],
			["text", item.name, 3, "a text keyset needs a string without a NUL"],
			["text", item.name, "a\0b", "a text keyset needs a string without a NUL"],
		] as const)(
			"says what a %s keyset needs when the value is wrong",
			(kind, column, value, needs) => {
				expect(() =>
					keysetOf([{ column, descending: false, kind }], {
						id: "x",
						values: [value],
					}),
				).toThrow(
					new TypeError(
						`postgresKeysetCreate: after.values[0]: ${needs}, found ${JSON.stringify(value)}`,
					),
				);
			},
		);

		it("names the sort whose value is wrong", () => {
			expect(() =>
				keysetOf([nameAsc, scoreAsc], { id: "x", values: ["a", 9.5] }),
			).toThrow(/after\.values\[1\]: an integer keyset needs/);
		});

		it("refuses a value that is neither a number nor a string", () => {
			expect(() =>
				Reflect.apply(keysetOf, undefined, [
					[nameAsc],
					{ id: "x", values: [undefined] },
				]),
			).toThrow(TypeError);
		});

		it.each([[0], [1], [3]])(
			"throws a TypeError for %i values on two sorts",
			(length) => {
				expect(() =>
					keysetOf([nameAsc, scoreAsc], {
						id: "x",
						values: Array.from({ length }, () => 1),
					}),
				).toThrow(
					new TypeError(
						`postgresKeysetCreate: after.values: needs 2 values, one per sort, found ${length}`,
					),
				);
			},
		);

		it("takes any string without a NUL for a text keyset, and an instant without a fraction for a date", () => {
			expect(
				keysetOf([nameAsc], { id: "x", values: ["not an instant"] }).where,
			).toBeDefined();
			expect(
				keysetOf([sortOf("date", item.at)], {
					id: "x",
					values: ["2026-01-01T00:00:00Z"],
				}).where,
			).toBeDefined();
		});

		it("refuses a date with text around it", () => {
			for (const value of [
				"on 2026-01-01T00:00:00.000Z",
				"2026-01-01T00:00:00.000Z.",
			]) {
				expect(() =>
					keysetOf([sortOf("date", item.at)], { id: "x", values: [value] }),
				).toThrow(TypeError);
			}
		});

		it("takes an ISO instant with any offset for a date keyset", () => {
			for (const value of [
				"2026-01-01T00:00:00.000Z",
				"2026-01-01T02:00:00.123456+05:00",
			]) {
				expect(
					keysetOf([sortOf("date", item.at)], { id: "x", values: [value] })
						.where,
				).toBeDefined();
			}
		});

		it.each([
			{ kind: "number", value: "3" },
			{ kind: "number", value: Number.NaN },
			{ kind: "text", value: 3 },
			{ kind: "date", value: "not a date" },
			{ kind: "date", value: "2026" },
			{ kind: "date", value: "2026-02-30T00:00:00.000Z" },
			{ kind: "date", value: "2026-01-01T00:00:00" },
			{ kind: "date", value: "0000-01-01T00:00:00.000Z" },
			{ kind: "date", value: 3 },
		] as const)(
			"throws a TypeError for a $kind keyset after $value",
			({ kind, value }) => {
				expect(() =>
					keysetOf([sortOf(kind, item.score)], { id: "x", values: [value] }),
				).toThrow(TypeError);
			},
		);

		// Postgres refuses a number its integer column cannot hold; a missed cursor check fails here,
		// not as a 500 from Postgres.
		it.each([
			{ column: "score", kind: "integer", value: 9.5 },
			{ column: "score", kind: "integer", value: 3e9 },
			{ column: "score", kind: "number", value: -3e9 },
			{ column: "score", kind: "number", value: 9.5 },
			{ column: "rank", kind: "number", value: 40_000 },
			{ column: "seq", kind: "integer", value: 2 ** 31 },
			{ column: "smallSeq", kind: "number", value: -40_000 },
		] as const)(
			"throws a TypeError for a $kind keyset on $column after $value",
			({ column, kind, value }) => {
				expect(() =>
					keysetOf([sortOf(kind, item[column])], { id: "x", values: [value] }),
				).toThrow(/needs an integer from/);
			},
		);

		it("takes a number its column holds", () => {
			for (const [column, kind, value] of [
				["score", "integer", 2 ** 31 - 1],
				["score", "number", -(2 ** 31)],
				["rank", "number", -32_768],
				["rank", "number", 32_767],
				["ratio", "number", 9.5],
				// A serial holds what its integer holds, zero and negatives too.
				["seq", "integer", 0],
				["seq", "number", -5],
				["smallSeq", "number", -32_768],
			] as const) {
				expect(
					keysetOf([sortOf(kind, item[column])], { id: "x", values: [value] })
						.where,
				).toBeDefined();
			}
		});

		it("refuses a smallint just over its range", () => {
			expect(() =>
				keysetOf([sortOf("number", item.rank)], { id: "x", values: [32_768] }),
			).toThrow(/needs an integer from/);
		});
	});

	describe("a sort that does not fit", () => {
		it("refuses a kind that is none of the four, on the first page too", () => {
			expect(() =>
				keysetOf([
					nameAsc,
					Reflect.apply(sortOf, undefined, ["Text", item.score]),
				]),
			).toThrow(
				new TypeError(
					'postgresKeysetCreate: sorts[1].kind must be "date", "integer", "number" or "text", found "Text"',
				),
			);
		});

		// cursorDecode lets through any int4 value, so `integer` on a narrower or non-integer column
		// would still fail: it throws even on the first page, where a test meets it.
		it.each(["rank", "ratio", "smallSeq"] as const)(
			"throws a TypeError for an integer keyset on %s",
			(column) => {
				expect(() => keysetOf([sortOf("integer", item[column])])).toThrow(
					new TypeError(
						`postgresKeysetCreate: sorts[0].column: an integer keyset needs an integer or serial column, found ${item[column].getSQLType()}`,
					),
				);
			},
		);
	});
});
