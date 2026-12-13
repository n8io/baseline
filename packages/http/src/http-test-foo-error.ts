import type { HttpErrorStatus } from "./index.ts";

// The errors of the Foo bounded context, which the tests answer with a status each.
type HttpTestFooError =
	| { type: "FooNotFound" }
	| { type: "FooNameTaken" }
	| { type: "FooForbidden" }
	| { type: "FooArchived" };

/** The status each `HttpTestFooError` answers with. */
export const httpTestFooErrorStatus: {
	readonly FooArchived: 409;
	readonly FooForbidden: 403;
	readonly FooNameTaken: 409;
	readonly FooNotFound: 404;
} = {
	FooArchived: 409,
	FooForbidden: 403,
	FooNameTaken: 409,
	FooNotFound: 404,
} satisfies HttpErrorStatus<HttpTestFooError>;
