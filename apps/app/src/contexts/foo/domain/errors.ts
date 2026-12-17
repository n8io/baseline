import type { Id } from "@n8io/baseline-id";

export class FooNotFoundError extends Error {
	readonly type = "FooNotFound";
	readonly fooId: Id<"foo">;
	constructor(fooId: Id<"foo">) {
		super(`Foo ${fooId} not found`);
		this.fooId = fooId;
	}
}

export class FooNameTakenError extends Error {
	readonly type = "FooNameTaken";
	// Not `name`: that would shadow Error.name.
	readonly fooName: string;
	constructor(fooName: string) {
		super(`A foo named ${fooName} already exists`);
		this.fooName = fooName;
	}
}

// No fooId when the Actor may not create a foo at all.
export class FooForbiddenError extends Error {
	readonly type = "FooForbidden";
	readonly fooId: Id<"foo"> | null;
	constructor(fooId?: Id<"foo"> | null) {
		super(fooId ? `Not allowed to change foo ${fooId}` : "Not allowed");
		this.fooId = fooId ?? null;
	}
}

// RFC 9110 13.1.1: the request's If-Match did not match the foo's current ETag, so the write was refused.
export class FooPreconditionFailedError extends Error {
	readonly type = "FooPreconditionFailed";
	readonly fooId: Id<"foo">;
	constructor(fooId: Id<"foo">) {
		super(`Foo ${fooId} changed since it was read`);
		this.fooId = fooId;
	}
}

// The Foo already holds the most Bars it may.
export class BarCapError extends Error {
	readonly type = "BarCap";
	readonly fooId: Id<"foo">;
	readonly max: number;
	constructor({ fooId, max }: { fooId: Id<"foo">; max: number }) {
		super(`Foo ${fooId} already has ${max} bars`);
		this.fooId = fooId;
		this.max = max;
	}
}

export type FooError =
	| FooNotFoundError
	| FooNameTakenError
	| FooForbiddenError
	| FooPreconditionFailedError
	| BarCapError;
// wiring: errors
