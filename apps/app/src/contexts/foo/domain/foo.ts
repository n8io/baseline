import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { err, ok, type Result } from "@n8io/baseline-result";
import { z } from "zod";
import { cursorSchema } from "../../../cursor-schema.ts";
import { idSchemaCreate } from "../../../id-schema.ts";
import { sortListSchemaCreate } from "../../../sort-list.ts";
import { textSchema } from "../../../text-schema.ts";
import { FooForbiddenError } from "./errors.ts";

// Schema casing: a schema that doubles as its type is PascalCase (Foo, FooCreateInput, and the
// API's FooResponse). A Domain event schema is camelCase (fooCreated) beside its PascalCase type.
export const Foo = z.object({
	id: idSchemaCreate("foo"),
	name: textSchema.trim().min(1).max(100),
	// The creating Actor's id.
	createdBy: textSchema,
	createdAt: z.date(),
	updatedAt: z.date(),
	archivedAt: z.date().nullable(),
});
export type Foo = Readonly<z.infer<typeof Foo>>;

export const FooCreateInput = Foo.pick({ name: true });
export type FooCreateInput = Readonly<z.infer<typeof FooCreateInput>>;

export const FooGetInput = z.object({ fooId: idSchemaCreate("foo") });
export type FooGetInput = Readonly<z.infer<typeof FooGetInput>>;

export const FooUpdateInput = z.object({
	fooId: idSchemaCreate("foo"),
	// A merge patch (RFC 7396): a field left out stays.
	name: Foo.shape.name.optional(),
});
export type FooUpdateInput = Readonly<z.infer<typeof FooUpdateInput>>;

// A condition on the foo as it stands when the write runs, such as an If-Match header (RFC 9110
// 13.1.1) the API turns into a test of the foo's ETag. A Use case checks it on the foo it locked,
// inside its transaction, so a concurrent write cannot slip in between; false is
// FooPreconditionFailedError. Left out, the write is unconditional. Not part of the input schemas:
// a function, so only code, never a request body, supplies it.
export type FooPrecondition = (foo: Foo) => boolean;
export type FooPreconditionInput = {
	readonly precondition?: FooPrecondition | null;
};

export const FooDeleteInput = z.object({
	fooId: idSchemaCreate("foo"),
});
export type FooDeleteInput = Readonly<z.infer<typeof FooDeleteInput>>;

// The page size bounds. The API's query schema reuses them: it coerces text, so it cannot reuse the schema.
export const fooListLimit = { default: 50, max: 100, min: 1 } as const;

// The fields a foo list sorts by. Every one is a NOT NULL column. Each is contract: narrowing the
// list is a breaking change, and so is adding a field no repository adapter knows.
export const fooSortFields = ["createdAt", "name", "updatedAt"] as const;
export type FooSortField = (typeof fooSortFields)[number];

export const FooListInput = z.object({
	limit: z
		.number()
		.int()
		.min(fooListLimit.min)
		.max(fooListLimit.max)
		.default(fooListLimit.default),
	cursor: cursorSchema.optional(),
	count: z.boolean().default(false),
	// Named filter: false lists foos still in use, true lists archived ones.
	archived: z.boolean().default(false),
	// An ordered list: `["-updatedAt", "name"]` is newest change first, then name A to Z. The id
	// breaks the last tie.
	sort: sortListSchemaCreate({
		fallback: ["-createdAt"],
		fields: fooSortFields,
	}),
});
export type FooListInput = Readonly<z.infer<typeof FooListInput>>;

// What a repository lists: createdBy keeps one owner's foos, null everyone's. Required, and not in
// the input schema: the Use case sets it from the Actor, never a request.
export type FooListQuery = FooListInput & {
	readonly createdBy: string | null;
};

export type FooList = {
	readonly items: readonly Foo[];
	readonly nextCursor: string | null;
	readonly total?: number;
};

// Foo guards its invariants here: a Use case builds or changes a Foo only through these, so it
// cannot save one that breaks an Invariant. Each is pure; the Use case passes in the id and the time.

// A new Foo, owned by the Actor creating it.
export const fooNew = ({
	actor,
	id,
	input,
	now,
}: {
	actor: Actor;
	id: Id<"foo">;
	input: FooCreateInput;
	now: Date;
}): Foo => ({
	id,
	name: input.name,
	createdBy: actor.id,
	createdAt: now,
	updatedAt: now,
	archivedAt: null,
});

// Scopes an Actor may hold over other people's foos: the one place their strings are spelled.
export const fooScope = {
	delete: "foo:delete",
	read: "foo:read",
	update: "foo:update",
} as const;
export const fooScopes = [
	fooScope.read,
	fooScope.update,
	fooScope.delete,
] as const;

// Whose foos an Actor may read: only its own, or everyone's (null) for a holder of any foo scope.
// Every read asks this one rule, so change it here to widen or narrow who sees what.
export const fooReadOwner = (actor: Actor): string | null =>
	fooScopes.some((scope) => actor.scopes.includes(scope)) ? null : actor.id;

export const fooCanRead = (foo: Foo, actor: Actor): boolean => {
	const owner = fooReadOwner(actor);
	return owner === null || foo.createdBy === owner;
};

// The owner or a holder of foo:update may change a foo.
export const fooCanUpdate = (foo: Foo, actor: Actor): boolean =>
	actor.scopes.includes(fooScope.update) || foo.createdBy === actor.id;

// The owner or a holder of foo:delete may delete a foo.
export const fooCanDelete = (foo: Foo, actor: Actor): boolean =>
	actor.scopes.includes(fooScope.delete) || foo.createdBy === actor.id;

export const fooRename = (
	foo: Foo,
	{ actor, name, now }: { actor: Actor; name?: string | undefined; now: Date },
): Result<Foo, FooForbiddenError> =>
	fooCanUpdate(foo, actor)
		? ok({ ...foo, name: name ?? foo.name, updatedAt: now })
		: err(new FooForbiddenError(foo.id));

// model-create-start: schedule
export const fooStaleDays = 30;

// A foo nobody has changed since this cut-off, and that is not archived yet, is stale.
export const fooStaleBefore = (now: Date): Date =>
	new Date(now.getTime() - fooStaleDays * 86_400_000);
// model-create-end: schedule

// piece-start: queue
export const fooCreated = z.object({ fooId: idSchemaCreate("foo") });
export type FooCreated = Readonly<z.infer<typeof fooCreated>>;

// A change to a foo that is not its creation or deletion: a rename or an archive.
export const fooUpdated = z.object({ fooId: idSchemaCreate("foo") });
export type FooUpdated = Readonly<z.infer<typeof fooUpdated>>;

export const fooDeleted = z.object({ fooId: idSchemaCreate("foo") });
export type FooDeleted = Readonly<z.infer<typeof fooDeleted>>;

export type FooEventMap = {
	"foo.created": FooCreated;
	"foo.deleted": FooDeleted;
	"foo.updated": FooUpdated;
};
// piece-end: queue
