import type { Inbox } from "@n8io/baseline-queue";
import { queueEventsPublisherMemoryCreate } from "@n8io/baseline-queue";
import { ok, type Result } from "@n8io/baseline-result";
import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
import { transactionPortsGuard } from "../../../../transaction-ports-guard.ts";
import type {
	FooTransaction,
	FooTransactionPorts,
} from "../../application/ports.ts";
import { barRepositoryMemoryCreate } from "./bar-repository.memory.ts";
import type { FooMemoryState } from "./foo-memory-state.ts";
import { fooRepositoryMemoryCreate } from "./foo-repository.memory.ts";

// Runs the work on a copy of the committed rows and swaps it in on ok; drops it on err or a
// throw. One transaction at a time.
export const fooTransactionMemoryCreate = (
	state: FooMemoryState,
): FooTransaction => {
	let tail: Promise<unknown> = Promise.resolve();

	const run = async <E>(
		work: (ports: FooTransactionPorts) => Promise<Result<unknown, E>>,
		// piece-start: queue
		inbox?: Inbox | null,
		// piece-end: queue
	): Promise<Result<unknown, E>> => {
		// piece-start: queue
		// An inbox seen before skips the work and returns ok; events reach state.published on commit.
		const inboxKey = inbox
			? JSON.stringify([inbox.consumer, inbox.eventId])
			: undefined;
		if (inboxKey !== undefined && state.inbox.has(inboxKey)) {
			return ok(undefined);
		}
		const pending: FooMemoryState["published"] = [];
		// piece-end: queue
		const scratch = {
			bars: structuredClone(state.bars),
			foos: structuredClone(state.foos),
			// wiring: memory-scratch
		};
		let open = true;
		try {
			const result = await work({
				barRepository: transactionPortsGuard(
					barRepositoryMemoryCreate(scratch),
					() => open,
				),
				// piece-start: queue
				fooEvents: transactionPortsGuard(
					queueEventsPublisherMemoryCreate({ published: pending }),
					() => open,
				),
				// piece-end: queue
				fooRepository: transactionPortsGuard(
					fooRepositoryMemoryCreate(scratch),
					() => open,
				),
				// wiring: transaction-ports
			});
			if (result.ok) {
				// mutates: a commit writes the scratch copy back into the shared memory state
				Object.assign(state, scratch);
				// piece-start: queue
				if (inboxKey !== undefined) state.inbox.add(inboxKey);
				// mutates: a commit adds its Events to the shared memory state
				state.published.push(...pending);
				// piece-end: queue
			}
			return result;
		} finally {
			open = false;
		}
	};

	return ((...args: Parameters<typeof run>) => {
		const result = tail.then(() => run(...args));
		tail = sharedPromiseIgnoreFailure({
			promise: result,
			reason:
				"the caller gets `result`; `tail` only keeps the next run waiting its turn",
		});
		return result;
	}) as FooTransaction;
};
