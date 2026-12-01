import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { ok, type Result } from "@n8io/baseline-result";
import { fooStaleBefore } from "../domain/foo.ts";
import type { FooPorts } from "./ports.ts";

// Foos archived per transaction. Each batch commits alone, under the 5 s transaction cap, and a
// crash keeps the batches already committed. With the queue each archived foo also publishes an
// Event: a few round trips and a lock held to the commit, so the batch stays small enough for the cap.
export const fooStaleArchiveBatch = 50;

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
				async (transaction) => {
					const ids = await transaction.fooRepository.archiveStale({
						before,
						limit: fooStaleArchiveBatch,
						now,
					});
					// piece-start: queue
					// In id order, so two overlapping runs lock their Event keys in the same order. The
					// cache and the live updates follow each Event.
					for (const fooId of [...ids].sort()) {
						await transaction.fooEvents.publish({
							data: { fooId },
							key: fooId,
							name: "foo.updated",
						});
					}
					// piece-end: queue
					return ok(ids);
				},
			);
			if (!archived.ok) return archived;
			total += archived.value.length;
			if (archived.value.length < fooStaleArchiveBatch) return ok(total);
		}
	};
