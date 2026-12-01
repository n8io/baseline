import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { err, ok, type Result } from "@n8io/baseline-result";
import { z } from "zod";
import { idSchemaCreate } from "../../../id-schema.ts";
import { FooBarCapError, FooForbiddenError } from "./errors.ts";
import { type Foo, fooCanUpdate, fooListLimit } from "./foo.ts";

// The context's second Model: a short note on one Foo. A Bar holds its Foo's id, never the
// Foo, and never outlives it: fooDelete deletes a Foo's Bars in the same transaction.
export const Bar = z.object({
	id: idSchemaCreate("bar"),
	fooId: idSchemaCreate("foo"),
	text: z.string().trim().min(1).max(500),
	// The creating Actor's id.
	createdBy: z.string(),
	createdAt: z.date(),
});
export type Bar = Readonly<z.infer<typeof Bar>>;

export const BarCreateInput = Bar.pick({ fooId: true, text: true });
export type BarCreateInput = Readonly<z.infer<typeof BarCreateInput>>;

// The most Bars one Foo holds, so listing, counting and deleting a Foo's Bars stay bounded.
export const barsPerFooMax = 1_000;

// The page size bounds: the foo list's, so both lists page alike.
export const barListLimit = fooListLimit;

export const BarListInput = z.object({
	fooId: Bar.shape.fooId,
	limit: z
		.number()
		.int()
		.min(barListLimit.min)
		.max(barListLimit.max)
		.default(barListLimit.default),
	cursor: z.string().optional(),
});
export type BarListInput = Readonly<z.infer<typeof BarListInput>>;

export type BarList = {
	readonly items: readonly Bar[];
	readonly nextCursor: string | null;
};

// A new Bar on a Foo. Taking the Foo, not its id, means a Bar is only ever built for a Foo that was
// found; whoever may change the Foo may add a Bar to it, until the Foo holds barsPerFooMax.
// `barCount` is how many it holds now, read while the Foo is locked.
export const barNew = ({
	actor,
	barCount,
	foo,
	id,
	input,
	now,
}: {
	actor: Actor;
	barCount: number;
	foo: Foo;
	id: Id<"bar">;
	input: Pick<BarCreateInput, "text">;
	now: Date;
}): Result<Bar, FooBarCapError | FooForbiddenError> => {
	if (!fooCanUpdate(foo, actor)) return err(new FooForbiddenError(foo.id));
	if (barCount >= barsPerFooMax) {
		return err(new FooBarCapError({ fooId: foo.id, max: barsPerFooMax }));
	}
	return ok({
		id,
		fooId: foo.id,
		text: input.text,
		createdBy: actor.id,
		createdAt: now,
	});
};
