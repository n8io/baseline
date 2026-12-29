import type { Actor } from "@n8io/baseline-authn";
import { ok, type Result } from "@n8io/baseline-result";
import type { BarList, BarListInput } from "../domain/bar.ts";
import type { FooNotFoundError } from "../domain/errors.ts";
import { fooReadableOrNotFound } from "./foo-readable-or-not-found.ts";
import type { FooPorts } from "./ports.ts";

// Whoever may read the foo may read its bars.
export const barList =
	({
		barReadRepository,
		fooReadRepository,
	}: Pick<FooPorts, "barReadRepository" | "fooReadRepository">) =>
	async (
		actor: Actor,
		input: BarListInput,
	): Promise<Result<BarList, FooNotFoundError>> => {
		const foo = await fooReadRepository.findById(input.fooId);
		const readable = fooReadableOrNotFound(foo, { actor, fooId: input.fooId });
		if (!readable.ok) return readable;
		return ok(await barReadRepository.list(input));
	};
