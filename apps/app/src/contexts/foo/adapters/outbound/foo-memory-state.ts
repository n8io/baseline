import type { Id } from "@n8io/baseline-id";
import type { Bar } from "../../domain/bar.ts";
import type { Foo } from "../../domain/foo.ts";

// The context's committed rows, one map per Model. The read repositories and the transaction
// share one state object; a transaction swaps in its copies on commit.
export type FooMemoryState = {
	bars: Map<Id<"bar">, Bar>;
	foos: Map<Id<"foo">, Foo>;
	// wiring: memory-state
	// piece-start: queue
	inbox: Set<string>;
	// Events reach it only on commit.
	published: { name: string; data: unknown; key: string }[];
	// piece-end: queue
};

export const fooMemoryStateCreate = (): FooMemoryState => ({
	bars: new Map(),
	foos: new Map(),
	// wiring: memory-state-create
	// piece-start: queue
	inbox: new Set(),
	published: [],
	// piece-end: queue
});
