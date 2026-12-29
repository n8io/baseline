import type { Actor } from "@n8io/baseline-authn";
import { err, ok, type Result } from "@n8io/baseline-result";
import { telemetrySpanAttributesSet } from "@n8io/baseline-telemetry/span";
import {
	FooForbiddenError,
	type FooNotFoundError,
	FooPreconditionFailedError,
} from "../domain/errors.ts";
import {
	type FooDeleteInput,
	type FooPreconditionInput,
	fooCanDelete,
} from "../domain/foo.ts";
import { fooReadableOrNotFound } from "./foo-readable-or-not-found.ts";
import type { FooPorts } from "./ports.ts";

export const fooDelete =
	(ports: FooPorts) =>
	async (
		actor: Actor,
		input: FooDeleteInput & FooPreconditionInput,
	): Promise<
		Result<
			void,
			FooNotFoundError | FooForbiddenError | FooPreconditionFailedError
		>
	> => {
		telemetrySpanAttributesSet({ "baseline.foo.id": input.fooId });
		// invariant: a Bar never outlives its Foo, so its Bars go in the same transaction.
		const result = await ports.fooTransaction<
			void,
			FooNotFoundError | FooForbiddenError | FooPreconditionFailedError
		>(async (transaction) => {
			// Locks the row, so a concurrent delete waits and then finds nothing.
			const found = fooReadableOrNotFound(
				await transaction.fooRepository.findByIdForUpdate(input.fooId),
				{ actor, fooId: input.fooId },
			);
			if (!found.ok) return found;
			const foo = found.value;
			if (!fooCanDelete(foo, actor)) {
				return err(new FooForbiddenError(input.fooId));
			}
			// Against the locked foo, in this transaction: a concurrent write cannot slip in between.
			if (input.precondition && !input.precondition(foo)) {
				return err(new FooPreconditionFailedError(input.fooId));
			}
			await transaction.barRepository.deleteByFooId(foo.id);
			const deleted = await transaction.fooRepository.delete(foo.id);
			if (!deleted.ok) return deleted;
			// piece-start: queue
			// The cache and the live updates follow this Event, so a crash after commit loses neither.
			await transaction.fooEvents.publish({
				data: { fooId: foo.id },
				key: foo.id,
				name: "foo.deleted",
			});
			// piece-end: queue
			return ok(undefined);
		});
		return result;
	};
