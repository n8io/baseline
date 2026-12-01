import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { ok, type Result } from "@n8io/baseline-result";
import { fooStaleBefore } from "../domain/foo.ts";
import type { FooPorts } from "./ports.ts";

// The Schedule's Use case: archives every foo that is stale as of now and returns how many.
// `actor` is unused but required, so every caller states who is asking.
export const fooStaleArchive =
	(ports: FooPorts) =>
	async (_actor: Actor): Promise<Result<number, never>> => {
		const archived = await ports.fooTransaction<Id<"foo">[], never>(
			async ({ fooRepository }) => {
				const now = ports.fooClock.now();
				return ok(await fooRepository.archiveStale(fooStaleBefore(now), now));
			},
		);
		if (!archived.ok) return archived;
		// After commit, outside the callback: a cached foo still shows no archive date.
		// piece-start: cache
		await Promise.all(
			archived.value.map((id) => ports.fooCache.invalidate(id)),
		);
		// piece-end: cache
		return ok(archived.value.length);
	};
