import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { err, ok, type Result } from "@n8io/baseline-result";
import { FooNotFoundError } from "../domain/errors.ts";
import { type Foo, fooCanRead } from "../domain/foo.ts";

// A foo the Actor may not read answers like a missing one, so nobody learns that it exists.
export const fooReadableOrNotFound = (
	foo: Foo | null | undefined,
	{ actor, fooId }: { actor: Actor; fooId: Id<"foo"> },
): Result<Foo, FooNotFoundError> =>
	foo && fooCanRead(foo, actor) ? ok(foo) : err(new FooNotFoundError(fooId));
