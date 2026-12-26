import { type Id, idCreate, idToUuid } from "@n8io/baseline-id";
import { describe, expect, it } from "vitest";
import {
	type Cursor,
	type CursorKind,
	type CursorMemorySort,
	cursorDecode,
	cursorEncode,
	cursorMemoryPage,
} from "./cursor.ts";
import { cursorSchemaLengthMax } from "./cursor-schema.ts";

const encoded = (value: unknown): string =>
	Buffer.from(JSON.stringify(value)).toString("base64url");

const decode = (
	cursor: string,
	kinds: readonly CursorKind[] = ["date"],
): Cursor<"invoice"> | null =>
	cursorDecode({ cursor, kinds, prefix: "invoice" });

describe("cursor", () => {
	it("decodes what it encodes, for one sort and for several", () => {
		const one: Cursor<"invoice"> = {
			id: idCreate("invoice"),
			kinds: ["date"],
			values: ["2026-11-03T00:00:00.000Z"],
		};
		const three: Cursor<"invoice"> = {
			id: idCreate("invoice"),
			kinds: ["date", "text", "integer"],
			values: ["2026-11-03T00:00:00.000Z", "a", 3],
		};

		expect(decode(cursorEncode(one))).toEqual(one);
		expect(decode(cursorEncode(three), three.kinds)).toEqual(three);
	});

	it("reads a cursor over the length max as none", () => {
		const id = idCreate("invoice");
		const long = cursorEncode({
			id,
			kinds: ["text"],
			values: ["a".repeat(cursorSchemaLengthMax)],
		});
		const fits = cursorEncode({ id, kinds: ["text"], values: ["a"] });

		expect(long.length).toBeGreaterThan(cursorSchemaLengthMax);
		expect(decode(long, ["text"])).toBeNull();
		expect(decode(fits, ["text"])).not.toBeNull();
	});

	it("reads a cursor that does not decode as none", () => {
		const id = idCreate("invoice");
		const kinds = ["date"];
		const values = ["2026-11-03T00:00:00.000Z"];

		expect(decode("not-a-cursor")).toBeNull();
		expect(decode(encoded(null))).toBeNull();
		expect(decode(encoded("text"))).toBeNull();
		expect(decode(encoded({ id, kinds, values }))).not.toBeNull();
		expect(decode(encoded({ id, kinds, values: [1] }))).toBeNull();
		expect(decode(encoded({ id: "x", kinds, values }))).toBeNull();
		expect(decode(encoded({ id: 3, kinds, values }))).toBeNull();
		// Right prefix, not an id.
		expect(decode(encoded({ id: "invoice_x", kinds, values }))).toBeNull();
		expect(decode(encoded({ id, kinds, values: "x" }))).toBeNull();
		expect(decode(encoded({ id, kinds: "date", values }))).toBeNull();
		expect(decode(encoded({ id, kinds: { 0: "date" }, values }))).toBeNull();
		expect(decode(encoded({ id, values }))).toBeNull();
		expect(decode(encoded({ id, kinds }))).toBeNull();
		// The old shape, one kind and one value.
		expect(decode(encoded({ id, kind: "date", value: values[0] }))).toBeNull();
	});

	it("reads a cursor from other sorts as none", () => {
		const cursor = cursorEncode({
			id: idCreate("invoice"),
			kinds: ["text"],
			values: ["2026-11-03T00:00:00.000Z"],
		});

		expect(decode(cursor, ["text"])).not.toBeNull();
		expect(decode(cursor, ["date"])).toBeNull();
		expect(decode(cursor, ["number"])).toBeNull();
	});

	it("reads a cursor with other kinds, in another number or order, as none", () => {
		const cursor = cursorEncode({
			id: idCreate("invoice"),
			kinds: ["text", "integer"],
			values: ["a", 1],
		});

		expect(decode(cursor, ["text", "integer"])).not.toBeNull();
		expect(decode(cursor, ["integer", "text"])).toBeNull();
		expect(decode(cursor, ["text", "number"])).toBeNull();
		expect(decode(cursor, ["text"])).toBeNull();
		expect(decode(cursor, ["text", "integer", "text"])).toBeNull();
		expect(decode(cursor, [])).toBeNull();
	});

	it("reads a cursor another sort wrote as none, though its kinds are the same", () => {
		const id = idCreate("invoice");
		const values = ["2026-11-03T00:00:00.000Z"];
		const cursor = cursorEncode({
			id,
			kinds: ["date"],
			sort: ["-createdAt"],
			values,
		});
		const read = (sort: readonly string[] | null) =>
			cursorDecode({ cursor, kinds: ["date"], prefix: "invoice", sort });

		expect(read(["-createdAt"])).toEqual({
			id,
			kinds: ["date"],
			sort: ["-createdAt"],
			values,
		});
		expect(read(["createdAt"])).toBeNull();
		expect(read(["-updatedAt"])).toBeNull();
		expect(read(["-createdAt", "name"])).toBeNull();
		expect(read([])).toBeNull();
		expect(read(null)).toBeNull();
		// A cursor that names no sort, or names it wrongly, is not this list's.
		for (const sort of [undefined, "-createdAt", { 0: "-createdAt" }, [1]]) {
			expect(
				cursorDecode({
					cursor: encoded({ id, kinds: ["date"], sort, values }),
					kinds: ["date"],
					prefix: "invoice",
					sort: ["-createdAt"],
				}),
			).toBeNull();
		}
	});

	it("reads a cursor with another number of values than kinds as none", () => {
		const id = idCreate("invoice");
		const kinds = ["text", "integer"];

		expect(
			decode(encoded({ id, kinds, values: ["a"] }), ["text", "integer"]),
		).toBeNull();
		expect(
			decode(encoded({ id, kinds, values: ["a", 1, 2] }), ["text", "integer"]),
		).toBeNull();
		expect(
			decode(encoded({ id, kinds, values: ["a", 1] }), ["text", "integer"]),
		).not.toBeNull();
	});

	it("reads a value that is not one of its kind as none", () => {
		const id = idCreate("invoice");
		const read = (kind: CursorKind, value: unknown) =>
			decode(encoded({ id, kinds: [kind], values: [value] }), [kind]);

		expect(read("date", "yesterday")).toBeNull();
		expect(read("date", "2026-02-30T00:00:00.000Z")).toBeNull();
		expect(read("date", "2026-11-03")).toBeNull();
		expect(read("date", "+010000-01-01T00:00:00.000Z")).toBeNull();
		expect(read("date", "0000-01-01T00:00:00.000Z")).toBeNull();
		expect(read("date", "0001-01-01T00:00:00.000Z")).not.toBeNull();
		expect(read("text", "a\u0000b")).toBeNull();
		expect(read("number", "3")).toBeNull();
		expect(read("number", null)).toBeNull();
		expect(read("text", 3)).toBeNull();
		expect(read("text", { a: 1 })).toBeNull();
		expect(read("number", 3)).not.toBeNull();
	});

	it("reads any one bad value among several as none", () => {
		const id = idCreate("invoice");
		const kinds = ["text", "integer", "date"] as const;
		const read = (values: unknown[]) =>
			decode(encoded({ id, kinds, values }), kinds);

		expect(read(["a", 1, "2026-11-03T00:00:00.000Z"])).not.toBeNull();
		expect(read([3, 1, "2026-11-03T00:00:00.000Z"])).toBeNull();
		expect(read(["a", 1.5, "2026-11-03T00:00:00.000Z"])).toBeNull();
		expect(read(["a", 1, "later"])).toBeNull();
	});

	// Postgres refuses a fraction or a value past int4 for an integer column: the list would answer
	// 500 instead of its first page.
	it("reads an integer cursor an integer column cannot hold as none", () => {
		const id = idCreate("invoice");
		const read = (value: unknown) =>
			decode(encoded({ id, kinds: ["integer"], values: [value] }), ["integer"]);

		for (const value of [9.5, 3e9, -3e9, 2 ** 31, -(2 ** 31) - 1, "3"]) {
			expect(read(value)).toBeNull();
		}
		for (const value of [0, -3, 2 ** 31 - 1, -(2 ** 31)]) {
			expect(read(value)).toEqual({ id, kinds: ["integer"], values: [value] });
		}
		// A number sort takes a fraction.
		expect(
			decode(encoded({ id, kinds: ["number"], values: [9.5] }), ["number"]),
		).not.toBeNull();
	});

	it("reads an id with another prefix as none", () => {
		const cursor = encoded({
			id: idCreate("customer"),
			kinds: ["text"],
			values: ["a"],
		});

		expect(decode(cursor, ["text"])).toBeNull();
	});
});

type Row = { id: Id<"invoice">; name: string; total: number };

describe("cursorMemoryPage", () => {
	const row = (name: string, total: number): Row => ({
		id: idCreate("invoice"),
		name,
		total,
	});
	// Equal totals and names that differ only in case, so ties and byte order both matter.
	const rows = [
		row("b", 2),
		row("B", 1),
		row("a", 2),
		row("A", 3),
		row("b", 1),
		row("a", 2),
		row("b", 3),
	];
	const nameSort = (descending: boolean): CursorMemorySort<Row> => ({
		descending,
		kind: "text",
		value: (r) => r.name,
	});
	const totalSort = (descending: boolean): CursorMemorySort<Row> => ({
		descending,
		kind: "integer",
		value: (r) => r.total,
	});

	// Written apart from cursorMemoryPage's own comparison, on purpose.
	const expectedOrder = (sorts: readonly CursorMemorySort<Row>[]): Row[] =>
		[...rows].sort((a, b) => {
			for (const sort of sorts) {
				const [x, y] = [sort.value(a), sort.value(b)];
				if (x !== y) return (x < y ? -1 : 1) * (sort.descending ? -1 : 1);
			}
			const last = sorts.at(-1)?.descending ? -1 : 1;
			return last * (idToUuid(a.id) < idToUuid(b.id) ? -1 : 1);
		});

	const pages = (
		sorts: readonly CursorMemorySort<Row>[],
		limit: number,
	): Row[][] => {
		const kinds = sorts.map((sort) => sort.kind);
		const seen: Row[][] = [];
		let after: Cursor<"invoice"> | null = null;
		for (let guard = 0; guard < 20; guard += 1) {
			const page: { items: Row[]; nextCursor: string | null } =
				cursorMemoryPage({ after, items: rows, limit, sorts });
			seen.push(page.items);
			if (page.nextCursor === null) break;
			after = cursorDecode({
				cursor: page.nextCursor,
				kinds,
				prefix: "invoice",
			});
		}
		return seen;
	};

	it.each([
		{ name: "total", sorts: [totalSort(false)] },
		{ name: "total descending", sorts: [totalSort(true)] },
		{ name: "name", sorts: [nameSort(false)] },
		{ name: "name descending", sorts: [nameSort(true)] },
		{
			name: "name, total descending",
			sorts: [nameSort(false), totalSort(true)],
		},
		{
			name: "total descending, name",
			sorts: [totalSort(true), nameSort(false)],
		},
		{ name: "total, name", sorts: [totalSort(false), nameSort(false)] },
		{
			name: "name descending, total descending",
			sorts: [nameSort(true), totalSort(true)],
		},
	])("pages $name to the end, ties by id", ({ sorts }) => {
		for (const limit of [1, 2, 3, 10]) {
			expect(
				pages(sorts, limit)
					.flat()
					.map((r) => r.id),
			).toEqual(expectedOrder(sorts).map((r) => r.id));
		}
	});

	it("takes the id's direction from the last sort", () => {
		const ties = [row("a", 1), row("a", 1), row("a", 1)];
		const uuids = (descending: boolean) =>
			cursorMemoryPage({
				items: ties,
				limit: 10,
				sorts: [nameSort(descending)],
			}).items.map((r) => idToUuid(r.id));

		expect(uuids(false)).toEqual(uuids(false).toSorted());
		expect(uuids(true)).toEqual(uuids(false).toReversed());
	});

	it("fills every page but the last, and gives no cursor when everything fits", () => {
		expect(pages([totalSort(false)], 3).map((page) => page.length)).toEqual([
			3, 3, 1,
		]);
		expect(
			cursorMemoryPage({
				items: rows,
				limit: rows.length,
				sorts: [totalSort(false)],
			}).nextCursor,
		).toBeNull();
	});

	it("writes the kinds and the last item's value for each sort in the cursor", () => {
		const page = cursorMemoryPage({
			items: rows,
			limit: 2,
			sorts: [nameSort(false), totalSort(true)],
		});
		const last = page.items.at(-1);

		expect(
			cursorDecode({
				cursor: page.nextCursor ?? "",
				kinds: ["text", "integer"],
				prefix: "invoice",
			}),
		).toEqual({
			id: last?.id,
			kinds: ["text", "integer"],
			values: [last?.name, last?.total],
		});
	});

	it("throws a TypeError for a cursor another number of sorts wrote", () => {
		expect(() =>
			cursorMemoryPage({
				after: { id: idCreate("invoice"), kinds: ["text"], values: ["a"] },
				items: rows,
				limit: 2,
				sorts: [nameSort(false), totalSort(false)],
			}),
		).toThrow(TypeError);
	});
});
