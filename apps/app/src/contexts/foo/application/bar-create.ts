import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import type { Result } from "@n8io/baseline-result";
import { telemetrySpanAttributesSet } from "@n8io/baseline-telemetry/span";
import { type Bar, type BarCreateInput, barNew } from "../domain/bar.ts";
import type {
	BarCapError,
	FooForbiddenError,
	FooNotFoundError,
} from "../domain/errors.ts";
import { fooReadableOrNotFound } from "./foo-readable-or-not-found.ts";
import type { FooPorts } from "./ports.ts";

export const barCreate =
	(ports: FooPorts) =>
	async (
		actor: Actor,
		input: BarCreateInput,
	): Promise<
		Result<Bar, FooNotFoundError | FooForbiddenError | BarCapError>
	> => {
		telemetrySpanAttributesSet({ "baseline.foo.id": input.fooId });
		// invariant: a Bar names a Foo that exists. The Foo stays locked until the Bar is in, so a
		// concurrent fooDelete waits and then deletes the new Bar too. The lock also makes the count
		// below true until the insert: two creates cannot both take the last place.
		return ports.fooTransaction<
			Bar,
			FooNotFoundError | FooForbiddenError | BarCapError
		>(async (transaction) => {
			const found = fooReadableOrNotFound(
				await transaction.fooRepository.findByIdForUpdate(input.fooId),
				{ actor, fooId: input.fooId },
			);
			if (!found.ok) return found;
			const foo = found.value;
			const bar = barNew({
				actor,
				barCount: await transaction.barRepository.countByFooId(foo.id),
				foo,
				id: idCreate("bar"),
				input,
				now: ports.fooClock.now(),
			});
			if (bar.ok) await transaction.barRepository.insert(bar.value);
			return bar;
		});
	};
