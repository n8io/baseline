import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { ok, type Result } from "@n8io/baseline-result";
import { fooStaleBefore } from "../domain/foo.ts";
import type { FooPorts } from "./ports.ts";

// Foos archived per transaction. Each batch commits alone, under the 5 s transaction cap, and a
// crash keeps the batches already committed.
export const fooStaleArchiveBatch = 1_000;

// The Schedule's Use case: archives every foo that is stale as of now, one batch per transaction,
// and returns how many. `actor` is unused but required, so every caller states who is asking.
export const fooStaleArchive =
	(ports: FooPorts) =>
	async (_actor: Actor): Promise<Result<number, never>> => {
		const now = ports.fooClock.now();
		const before = fooStaleBefore(now);
		let total = 0;
		// mutates: a counter local to the run, so a long backlog keeps one frame
		for (;;) {
			const archived = await ports.fooTransaction<Id<"foo">[], never>(
				async ({ fooRepository }) =>
					ok(
						await fooRepository.archiveStale({
							before,
							limit: fooStaleArchiveBatch,
							now,
						}),
					),
			);
			if (!archived.ok) return archived;
			// After each commit, outside the callback: a cached foo still shows no archive date.
			// piece-start: cache
			await Promise.all(
				archived.value.map((id) => ports.fooCache.invalidate(id)),
			);
			// piece-end: cache
			total += archived.value.length;
			if (archived.value.length < fooStaleArchiveBatch) return ok(total);
		}
	};
