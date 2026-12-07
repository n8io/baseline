import type { Id } from "@n8io/baseline-id";
import { cursorDecode, cursorMemoryPage } from "../../../../cursor.ts";
import type { Bar } from "../../domain/bar.ts";
import type { BarRepository } from "../../domain/repositories.ts";

// Copies in and out, like Postgres, so no caller shares a row.
export const barRepositoryMemoryCreate = (state: {
	bars: Map<Id<"bar">, Bar>;
}): BarRepository => ({
	countByFooId: async (fooId) =>
		[...state.bars.values()].filter((bar) => bar.fooId === fooId).length,
	deleteByFooId: async (fooId) => {
		let deleted = 0;
		for (const bar of [...state.bars.values()]) {
			if (bar.fooId !== fooId) continue;
			state.bars.delete(bar.id);
			deleted += 1;
		}
		return deleted;
	},
	insert: async (bar) => {
		if (state.bars.has(bar.id)) {
			throw new Error(`Bar ${bar.id} already exists`);
		}
		state.bars.set(bar.id, structuredClone(bar));
	},
	list: async ({ cursor, fooId, limit }) => {
		const page = cursorMemoryPage({
			after: cursor
				? cursorDecode({ cursor, kinds: ["date"], prefix: "bar" })
				: null,
			// Ties go by id as Postgres compares the uuid, so both adapters list in one order.
			items: [...state.bars.values()].filter((bar) => bar.fooId === fooId),
			limit,
			sorts: [
				{
					descending: false,
					kind: "date",
					value: (bar) => bar.createdAt.toISOString(),
				},
			],
		});
		return {
			items: page.items.map((bar) => structuredClone(bar)),
			nextCursor: page.nextCursor,
		};
	},
});
