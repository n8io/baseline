import { type Id, idFromUuid } from "@n8io/baseline-id";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	type Cursor,
	type CursorKind,
	type CursorMemorySort,
	cursorDecode,
	cursorEncode,
	cursorMemoryPage,
} from "./cursor.ts";

type Item = { id: Id<"item">; rank: number; tag: string };

const idArbitrary = fc.uuid().map((uuid) => idFromUuid("item", uuid));

// A value each kind accepts: text without NUL, an instant a four-digit year writes, an int4, a finite number.
const valueArbitrary: Record<CursorKind, fc.Arbitrary<number | string>> = {
	date: fc
		.date({
			noInvalidDate: true,
			max: new Date("9999-12-31"),
			min: new Date("1000-01-01"),
		})
		.map((date) => date.toISOString()),
	integer: fc.integer({ max: 2 ** 31 - 1, min: -(2 ** 31) }),
	number: fc
		// JSON has no -0: it writes it as 0.
		.double({ noNaN: true, noDefaultInfinity: true })
		.map((number) => (Object.is(number, -0) ? 0 : number)),
	text: fc.string().map((text) => text.replaceAll("\0", "")),
};

const kindArbitrary = fc.constantFrom<CursorKind>(
	"date",
	"integer",
	"number",
	"text",
);

// One to three sorts, each with a value of its kind.
const cursorArbitrary: fc.Arbitrary<Cursor<"item">> = fc
	.array(kindArbitrary, { maxLength: 3, minLength: 1 })
	.chain((kinds) =>
		fc.record({
			id: idArbitrary,
			kinds: fc.constant(kinds),
			values: fc.tuple(...kinds.map((kind) => valueArbitrary[kind])),
		}),
	);

describe("cursor properties", () => {
	it("cursorDecode returns what cursorEncode wrote, for every kind", async () => {
		await fc.assert(
			fc.property(cursorArbitrary, (cursor) => {
				expect(
					cursorDecode({
						cursor: cursorEncode(cursor),
						kinds: cursor.kinds,
						prefix: "item",
					}),
				).toEqual(cursor);
			}),
		);
	});

	it("cursorDecode reads a cursor of other kinds as none", async () => {
		await fc.assert(
			fc.property(
				cursorArbitrary,
				fc.array(kindArbitrary, { maxLength: 3, minLength: 1 }),
				(cursor, kinds) => {
					const decoded = cursorDecode({
						cursor: cursorEncode(cursor),
						kinds,
						prefix: "item",
					});

					expect(decoded === null).toBe(kinds.join() !== cursor.kinds.join());
				},
			),
		);
	});

	it("cursorDecode never throws on any string", async () => {
		await fc.assert(
			fc.property(fc.string(), (cursor) => {
				expect(() =>
					cursorDecode({ cursor, kinds: ["text"], prefix: "item" }),
				).not.toThrow();
			}),
		);
	});

	it("cursorDecode never throws on any JSON the cursor could hold", async () => {
		await fc.assert(
			fc.property(fc.json(), (json) => {
				expect(() =>
					cursorDecode({
						cursor: Buffer.from(json).toString("base64url"),
						kinds: ["text", "integer"],
						prefix: "item",
					}),
				).not.toThrow();
			}),
		);
	});

	it("paging through items returns each once, in sort order, whatever the page size", async () => {
		const items = fc.uniqueArray(
			fc.record({
				id: idArbitrary,
				rank: fc.integer({ max: 5, min: 0 }),
				tag: fc.constantFrom("a", "B", "b", "ab"),
			}),
			{ selector: (item) => item.id },
		);

		await fc.assert(
			fc.property(
				items,
				fc.integer({ max: 7, min: 1 }),
				fc.boolean(),
				fc.boolean(),
				(all, limit, rankDescending, tagDescending) => {
					const sorts: CursorMemorySort<Item>[] = [
						{
							descending: rankDescending,
							kind: "integer",
							value: (item) => item.rank,
						},
						{
							descending: tagDescending,
							kind: "text",
							value: (item) => item.tag,
						},
					];
					const kinds = sorts.map((sort) => sort.kind);
					const seen: string[] = [];
					let after: Cursor<"item"> | null = null;
					for (let page = 0; page <= all.length; page++) {
						const result: { items: Item[]; nextCursor: string | null } =
							cursorMemoryPage<"item", Item>({
								after,
								items: all,
								limit,
								sorts,
							});
						seen.push(...result.items.map((item) => item.id));
						if (result.nextCursor === null) break;
						after = cursorDecode({
							cursor: result.nextCursor,
							kinds,
							prefix: "item",
						});
					}
					const once = cursorMemoryPage({
						items: all,
						limit: all.length + 1,
						sorts,
					});

					expect(seen).toEqual(once.items.map((item) => item.id));
					expect(new Set(seen).size).toBe(all.length);
				},
			),
		);
	});
});
