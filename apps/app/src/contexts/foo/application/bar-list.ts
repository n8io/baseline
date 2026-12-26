import type { Actor } from "@n8io/baseline-authn";
import { err, ok, type Result } from "@n8io/baseline-result";
import type { BarList, BarListInput } from "../domain/bar.ts";
import { FooNotFoundError } from "../domain/errors.ts";
import { fooCanRead } from "../domain/foo.ts";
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
		if (!foo || !fooCanRead(foo, actor)) {
			return err(new FooNotFoundError(input.fooId));
		}
		return ok(await barReadRepository.list(input));
	};
