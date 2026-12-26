import type { Actor } from "@n8io/baseline-authn";
import { ok, type Result } from "@n8io/baseline-result";
import {
	type FooList,
	type FooListInput,
	fooReadOwner,
} from "../domain/foo.ts";
import type { FooPorts } from "./ports.ts";

// Lists only what the Actor may read, so pages and totals never count a foo it cannot see.
export const fooList =
	({ fooReadRepository }: Pick<FooPorts, "fooReadRepository">) =>
	async (actor: Actor, input: FooListInput): Promise<Result<FooList, never>> =>
		ok(
			await fooReadRepository.list({
				...input,
				createdBy: fooReadOwner(actor),
			}),
		);
