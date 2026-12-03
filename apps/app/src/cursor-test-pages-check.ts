import { type Id, idToUuid } from "@n8io/baseline-id";
import { expect } from "vitest";

// A sort's field: the sort value without its leading "-".
type CursorTestSortField<S extends string> = S extends `-${infer F}` ? F : S;

// Byte order for strings, as COLLATE "C" compares. Written apart from cursorMemoryPage's own
// order on purpose: the check must not share the code it checks.
const compare = (a: number | string, b: number | string): number =>
	typeof a === "string" && typeof b === "string"
		? Buffer.compare(Buffer.from(a), Buffer.from(b))
		: a < b
			? -1
			: a > b
				? 1
				: 0;

// A repository contract test helper: for every sort order, pages through `list` two items at a
// time and expects every item once, in keyset order: each sort in turn, then the id as Postgres
// compares the uuid, in the direction of the last sort. A sort order is a list of sort strings
// (`["-updatedAt", "name"]`); pass mixed directions too. Pass items with ties on the sort values,
// so the later sorts and the id tie-break count. `list` pages the same items `items` lists,
// filters applied.
export const cursorTestPagesCheck = async <
	P extends string,
	T extends { id: Id<P> },
	S extends string,
>({
	items,
	list,
	sorts,
	sortValues,
}: {
	items: readonly T[];
	list: (input: {
		cursor?: string | undefined;
		limit: number;
		sort: S[];
	}) => Promise<{
		items: readonly T[];
		nextCursor: string | null;
		total?: number;
	}>;
	sorts: readonly (readonly S[])[];
	sortValues: Record<CursorTestSortField<S>, (item: T) => number | string>;
}): Promise<void> => {
	const limit = 2;
	expect(items.length).toBeGreaterThan(limit);
	expect(sorts.length).toBeGreaterThan(0);
	// Without a tie on some sort value, the id tie-break is never tested.
	const fields = Object.values<(item: T) => number | string>(sortValues);
	expect(
		fields.some(
			(sortValue) => new Set(items.map(sortValue)).size < items.length,
		),
		"no tie on any sort value",
	).toBe(true);
	for (const order of sorts) {
		const label = order.join(",");
		expect(order.length, label).toBeGreaterThan(0);
		const keys = order.map((sort) => ({
			descending: sort.startsWith("-"),
			sortValue: sortValues[sort.replace(/^-/, "") as CursorTestSortField<S>],
		}));
		const lastDirection = keys.at(-1)?.descending ? -1 : 1;
		const expected = items
			.toSorted((a, b) => {
				for (const { descending, sortValue } of keys) {
					const found = compare(sortValue(a), sortValue(b));
					if (found !== 0) return (descending ? -1 : 1) * found;
				}
				return lastDirection * compare(idToUuid(a.id), idToUuid(b.id));
			})
			.map((item) => item.id);
		const seen: Id<P>[] = [];
		let cursor: string | undefined;
		for (let pages = 0; ; pages += 1) {
			if (pages > items.length) throw new Error(`${label} never ended`);
			const page = await list({ cursor, limit, sort: [...order] });
			// Without `count` there is no total.
			expect(page.total, label).toBeUndefined();
			seen.push(...page.items.map((item) => item.id));
			if (page.nextCursor === null) {
				expect(page.items.length, label).toBeLessThanOrEqual(limit);
				break;
			}
			// Every page before the last is full.
			expect(page.items.length, label).toBe(limit);
			cursor = page.nextCursor;
		}
		expect(seen, label).toEqual(expected);
	}
};
