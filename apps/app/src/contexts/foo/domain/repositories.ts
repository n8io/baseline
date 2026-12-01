import type { Id } from "@n8io/baseline-id";
import type { Result } from "@n8io/baseline-result";
import type { Bar, BarList, BarListInput } from "./bar.ts";
import type { FooNameTakenError, FooNotFoundError } from "./errors.ts";
import type { Foo, FooList, FooListInput } from "./foo.ts";

export type FooReadRepository = {
	findById(id: Id<"foo">): Promise<Foo | undefined>;
	list(input: FooListInput): Promise<FooList>;
};

// Each write names only the errors it can return.
export type FooRepositoryInsertError = FooNameTakenError;
export type FooRepositoryUpdateError = FooNameTakenError | FooNotFoundError;
export type FooRepositoryDeleteError = FooNotFoundError;

// Writes happen only through this, and only fooTransaction hands it out.
export type FooRepository = FooReadRepository & {
	// Reads like findById and locks the row until the transaction ends: read through this before
	// a write that depends on what was read, so a concurrent write waits instead of being undone.
	findByIdForUpdate(id: Id<"foo">): Promise<Foo | undefined>;
	insert(foo: Foo): Promise<Result<Foo, FooRepositoryInsertError>>;
	// A row deleted since it was read answers FooNotFoundError, never a throw.
	update(foo: Foo): Promise<Result<Foo, FooRepositoryUpdateError>>;
	delete(id: Id<"foo">): Promise<Result<void, FooRepositoryDeleteError>>;
	// model-create-start: schedule
	// Archives at most `limit` foos with updatedAt < before and archivedAt null; returns their ids,
	// so the caller can clear what it cached of them. Fewer than `limit` means none are left.
	archiveStale(input: {
		before: Date;
		limit: number;
		now: Date;
	}): Promise<Id<"foo">[]>;
	// model-create-end: schedule
};
// wiring: repositories

export type BarReadRepository = {
	// One page of a foo's bars, oldest first.
	list(input: BarListInput): Promise<BarList>;
};

// Writes happen only through this, and only fooTransaction hands it out.
export type BarRepository = BarReadRepository & {
	insert(bar: Bar): Promise<void>;
	// How many bars the foo holds: at most barsPerFooMax, so the delete below stays bounded.
	countByFooId(fooId: Id<"foo">): Promise<number>;
	// Returns how many it deleted.
	deleteByFooId(fooId: Id<"foo">): Promise<number>;
};
