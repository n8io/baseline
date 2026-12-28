import type { Actor } from "@n8io/baseline-authn";
import { err, type Result } from "@n8io/baseline-result";
import { telemetrySpanAttributesSet } from "@n8io/baseline-telemetry/span";
import {
	type FooForbiddenError,
	type FooNameTakenError,
	type FooNotFoundError,
	FooPreconditionFailedError,
} from "../domain/errors.ts";
import {
	type Foo,
	type FooPreconditionInput,
	type FooUpdateInput,
	fooRename,
} from "../domain/foo.ts";
import { fooReadableOrNotFound } from "./foo-readable-or-not-found.ts";
import type { FooPorts } from "./ports.ts";

export const fooUpdate =
	(ports: FooPorts) =>
	async (
		actor: Actor,
		input: FooUpdateInput & FooPreconditionInput,
	): Promise<
		Result<
			Foo,
			| FooNotFoundError
			| FooNameTakenError
			| FooForbiddenError
			| FooPreconditionFailedError
		>
	> => {
		telemetrySpanAttributesSet({ "baseline.foo.id": input.fooId });
		const result = await ports.fooTransaction<
			Foo,
			| FooNotFoundError
			| FooNameTakenError
			| FooForbiddenError
			| FooPreconditionFailedError
		>(async (transaction) => {
			// Locks the row: a concurrent write waits until this commits instead of being undone.
			const found = fooReadableOrNotFound(
				await transaction.fooRepository.findByIdForUpdate(input.fooId),
				{ actor, fooId: input.fooId },
			);
			if (!found.ok) return found;
			const foo = found.value;
			const renamed = fooRename(foo, {
				actor,
				name: input.name,
				now: ports.fooClock.now(),
			});
			if (!renamed.ok) return renamed;
			// Against the locked foo, in this transaction: a concurrent write cannot slip in between.
			if (input.precondition && !input.precondition(foo)) {
				return err(new FooPreconditionFailedError(input.fooId));
			}
			const updated = await transaction.fooRepository.update(renamed.value);
			// piece-start: queue
			// The cache and the live updates follow this Event, so a crash after commit loses neither.
			if (updated.ok) {
				await transaction.fooEvents.publish({
					data: { fooId: input.fooId },
					key: input.fooId,
					name: "foo.updated",
				});
			}
			// piece-end: queue
			return updated;
		});
		return result;
	};
