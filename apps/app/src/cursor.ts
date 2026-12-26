import { type Id, idToUuid } from "@n8io/baseline-id";
import { cursorSchemaLengthMax } from "./cursor-schema.ts";

// What a list sorts on: text by code unit, a number, an `integer` column (a value it holds,
// -2147483648 to 2147483647), or an instant as an ISO string. Sort an integer column with
// `integer`: under `number` a cursor of 9.5 is a 500 instead of the first page.
export type CursorKind = "date" | "integer" | "number" | "text";

// A list page's position: the id of its last item and its value for each sort, in the order of the
// sorts, as base64url JSON. Every repository adapter of a Model, memory or Postgres, uses it, so a
// cursor from one reads the same in another. `kinds` says how its values compare. `sort` is the
// list's own `sort` that wrote it (`["-createdAt"]`); a list with one fixed order has none.
export type Cursor<P extends string> = {
	id: Id<P>;
	kinds: readonly CursorKind[];
	sort?: readonly string[] | null;
	values: readonly (number | string)[];
};

export const cursorEncode = <P extends string>(cursor: Cursor<P>): string =>
	Buffer.from(JSON.stringify(cursor)).toString("base64url");

const INTEGER_MAX = 2 ** 31 - 1;
const INTEGER_MIN = -(2 ** 31);

const valueIs = (kind: CursorKind, value: unknown): value is number | string =>
	kind === "integer"
		? typeof value === "number" &&
			Number.isInteger(value) &&
			value >= INTEGER_MIN &&
			value <= INTEGER_MAX
		: kind === "number"
			? typeof value === "number" && Number.isFinite(value)
			: typeof value === "string" &&
				// Postgres refuses a NUL in text and the year 0000, and reads only a four-digit year as an
				// instant: a date is exactly what Date#toISOString writes for the years 0001 to 9999.
				(kind === "text"
					? !value.includes("\0")
					: /^(?!0000)\d{4}-/.test(value) &&
						new Date(value).toISOString() === value);

const sortIs = (found: unknown, sort: readonly string[] | null): boolean =>
	sort === null
		? found === undefined
		: Array.isArray(found) &&
			found.length === sort.length &&
			sort.every((value, index) => found[index] === value);

// A cursor that is too long, does not decode, comes from another sort (its `sort` or its kinds differ, in length or in order),
// holds a value that is not its kind's, or whose id has another prefix, reads as none, so a mangled
// or stale link shows the first page.
export const cursorDecode = <P extends string>({
	cursor,
	kinds,
	prefix,
	sort,
}: {
	cursor: string;
	kinds: readonly CursorKind[];
	prefix: P;
	sort?: readonly string[] | null;
}): Cursor<P> | null => {
	if (cursor.length > cursorSchemaLengthMax) return null;
	try {
		const parsed: unknown = JSON.parse(
			Buffer.from(cursor, "base64url").toString(),
		);
		if (typeof parsed !== "object" || parsed === null) return null;
		const {
			id,
			kinds: found,
			sort: foundSort,
			values,
		} = parsed as Record<string, unknown>;
		if (
			typeof id !== "string" ||
			!id.startsWith(`${prefix}_`) ||
			!sortIs(foundSort, sort ?? null) ||
			!Array.isArray(found) ||
			!Array.isArray(values) ||
			found.length !== kinds.length ||
			values.length !== kinds.length ||
			kinds.some((kind, index) => found[index] !== kind) ||
			!kinds.every((kind, index) => valueIs(kind, values[index]))
		) {
			return null;
		}
		// Throws on an id that is no id, which reads as none too.
		idToUuid(id as Id<P>);
		return {
			id: id as Id<P>,
			kinds,
			...(sort ? { sort } : {}),
			values: values as (number | string)[],
		};
	} catch {
		// Bad JSON, an unparsable date and a malformed id all throw.
		return null;
	}
};

const valueOrder = (a: number | string, b: number | string): number =>
	typeof a === "string" && typeof b === "string"
		? // UTF-8 byte order, like COLLATE "C"; UTF-16 code units differ above U+FFFF.
			Buffer.compare(Buffer.from(a), Buffer.from(b))
		: a < b
			? -1
			: a > b
				? 1
				: 0;

// One sort of a memory page: the order, how the value compares, and where an item holds it.
export type CursorMemorySort<T> = {
	descending: boolean;
	kind: CursorKind;
	value: (item: T) => number | string;
};

// The memory adapter's page: the items after `after` in the order of postgresKeysetCreate (each
// sort in turn, then id as Postgres compares it, in the direction of the last sort; strings by
// byte, like COLLATE "C"), at most `limit`, and the cursor of the next page or null. `items` are
// already filtered. `sort` is what the cursor names as its writer. Throws a TypeError when `after` was not written by `sorts`.
export const cursorMemoryPage = <P extends string, T extends { id: Id<P> }>({
	after,
	items,
	limit,
	sort,
	sorts,
}: {
	after?: Cursor<P> | null;
	items: T[];
	limit: number;
	sort?: readonly string[] | null;
	sorts: readonly CursorMemorySort<T>[];
}): { items: T[]; nextCursor: string | null } => {
	if (after && after.values.length !== sorts.length) {
		throw new TypeError(
			`cursorMemoryPage: after holds ${after.values.length} values for ${sorts.length} sorts`,
		);
	}
	const idDirection = sorts.at(-1)?.descending ? -1 : 1;
	type Key = { uuid: string; values: readonly (number | string)[] };
	const compare = (a: Key, b: Key): number => {
		for (const [index, sort] of sorts.entries()) {
			const order = valueOrder(a.values[index] ?? "", b.values[index] ?? "");
			if (order !== 0) return (sort.descending ? -1 : 1) * order;
		}
		return idDirection * valueOrder(a.uuid, b.uuid);
	};
	const keyed = items.map((item) => ({
		item,
		uuid: idToUuid(item.id),
		values: sorts.map((sort) => sort.value(item)),
	}));
	keyed.sort(compare);
	const afterKey: Key | null = after
		? { uuid: idToUuid(after.id), values: after.values }
		: null;
	const rest = afterKey
		? keyed.filter((row) => compare(row, afterKey) > 0)
		: keyed;
	const page = rest.slice(0, limit);
	const last = page.at(-1);
	return {
		items: page.map((row) => row.item),
		nextCursor:
			rest.length > limit && last
				? cursorEncode({
						id: last.item.id,
						kinds: sorts.map(({ kind }) => kind),
						...(sort ? { sort } : {}),
						values: last.values,
					})
				: null,
	};
};
