import type { Actor } from "@n8io/baseline-authn";
import { err, type Result } from "@n8io/baseline-result";
import { telemetrySpanAttributesSet } from "@n8io/baseline-telemetry/span";
import { FooNotFoundError } from "../domain/errors.ts";
import type { Foo, FooGetInput } from "../domain/foo.ts";
import { fooReadableOrNotFound } from "./foo-readable-or-not-found.ts";
import type { FooPorts } from "./ports.ts";

export const fooGet =
	(ports: FooPorts) =>
	async (
		actor: Actor,
		input: FooGetInput,
	): Promise<Result<Foo, FooNotFoundError>> => {
		telemetrySpanAttributesSet({ "baseline.foo.id": input.fooId });
		// piece-start: cache
		const cached = await ports.fooCache.get(input.fooId);
		if (cached) {
			return fooReadableOrNotFound(cached, { actor, fooId: input.fooId });
		}
		// piece-end: cache
		const foo = await ports.fooReadRepository.findById(input.fooId);
		if (!foo) return err(new FooNotFoundError(input.fooId));
		// piece-start: cache
		// Not awaited: the cache tracks the write, and the response does not wait on the store.
		// mutates: fill stores the foo in the shared cache, not in ports
		ports.fooCache.fill(foo);
		// piece-end: cache
		return fooReadableOrNotFound(foo, { actor, fooId: input.fooId });
	};
