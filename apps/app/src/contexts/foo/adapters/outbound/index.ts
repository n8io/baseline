import type { Id } from "@n8io/baseline-id";
import { postgresDatabaseCreate } from "@n8io/baseline-postgres";
import type { Events } from "@n8io/baseline-queue";
import type { Connections } from "../../../../connections.ts";
import type { FooPorts } from "../../application/ports.ts";
import { barRepositoryPostgresCreate } from "./bar-repository.postgres.ts";
import { fooCacheCreate } from "./foo-cached.ts";
import { fooPortsMemoryCreate } from "./foo-ports.memory.ts";
import { fooRepositoryPostgresCreate } from "./foo-repository.postgres.ts";
import type { FooMemoryState } from "./foo-transaction.memory.ts";
import { fooTransactionPostgresCreate } from "./foo-transaction.postgres.ts";

// Picks each port's adapter from the connections the entry point opened: a real one, or
// "memory". Entry points own every connection.
export const fooPortsCreate = (connections: Connections): FooPorts => {
	const { database } = connections;
	// piece-start: queue
	// Events commit with the repository's rows: both real or both memory.
	const { events } = connections;
	if ((database === "memory") !== (events === "memory")) {
		throw new TypeError("database and events must both be real or both memory");
	}
	// piece-end: queue
	// piece-start: cache
	const fooCache = fooCacheCreate(connections.cacheStore);
	// piece-end: cache
	// piece-start: queue
	// memory:// runs no Worker, so a committed Event is reacted to here, in process, as its handlers do
	// on a real queue: clear the cache, then tell the watchers.
	const deliver: FooMemoryState["deliver"] = async (events) => {
		for (const { data, name } of events) {
			if (name === "foo.created") continue;
			const { fooId } = data as { fooId: Id<"foo"> };
			// piece-start: cache
			await fooCache.invalidate(fooId);
			// piece-end: cache
			// piece-start: live
			await connections.liveHub.send("foo", {
				id: fooId,
				type: name === "foo.deleted" ? "foo.deleted" : "foo.updated",
			});
			// piece-end: live
		}
	};
	// piece-end: queue
	const memory = fooPortsMemoryCreate();
	// piece-start: queue
	// mutates: the memory state is built on the line above and used only by this context's ports
	memory.state.deliver = deliver;
	// piece-end: queue
	// A memory database gives every repository and the transaction one shared memory state.
	const repositories =
		database === "memory"
			? memory.ports
			: {
					barReadRepository: barRepositoryPostgresCreate(
						postgresDatabaseCreate(database),
					),
					fooReadRepository: fooRepositoryPostgresCreate(
						postgresDatabaseCreate(database),
					),
					// wiring: read-repositories
					fooTransaction: fooTransactionPostgresCreate(
						database,
						// piece-start: queue
						events as Events, // real too: checked above.
						// piece-end: queue
					),
				};
	return {
		// piece-start: analytics
		fooAnalytics: {
			track: ({ actorId, fooId, name }) =>
				connections.analytics.track({
					actorId,
					name,
					properties: { fooId },
				}),
		},
		// piece-end: analytics
		// piece-start: cache
		fooCache,
		// piece-end: cache
		// piece-start: live
		fooLiveUpdates: {
			send: (update) => connections.liveHub.send("foo", update),
		},
		// piece-end: live
		barReadRepository: repositories.barReadRepository,
		fooReadRepository: repositories.fooReadRepository,
		// wiring: ports
		fooClock: connections.clock,
		fooTransaction: repositories.fooTransaction,
	};
};
