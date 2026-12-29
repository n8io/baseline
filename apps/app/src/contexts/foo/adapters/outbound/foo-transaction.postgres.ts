import {
	type PostgresPool,
	postgresDatabaseCreate,
	postgresTransactionRun,
} from "@n8io/baseline-postgres";
import {
	type Events,
	type Inbox,
	queueInboxInsert,
} from "@n8io/baseline-queue";
import { ok, type Result } from "@n8io/baseline-result";
import { transactionPortsGuard } from "../../../../transaction-ports-guard.ts";
import type {
	FooTransaction,
	FooTransactionPorts,
} from "../../application/ports.ts";
import type { FooEventMap } from "../../domain/foo.ts";
import { barRepositoryPostgresCreate } from "./bar-repository.postgres.ts";
import { fooRepositoryPostgresCreate } from "./foo-repository.postgres.ts";

// One Postgres transaction: everything the work writes, in every Model of the context,
// commits or rolls back together.
export const fooTransactionPostgresCreate = (
	pgPool: PostgresPool,
	// piece-start: queue
	// Events publish in the transaction; a repeated inbox skips the work and commits nothing.
	events: Events,
	// piece-end: queue
): FooTransaction =>
	(async <T, E>(
		work: (ports: FooTransactionPorts) => Promise<Result<T, E>>,
		// piece-start: queue
		inbox?: Inbox | null,
		// piece-end: queue
	) => {
		return postgresTransactionRun({
			pgPool,
			work: async (pgClient) => {
				let open = true;
				const isOpen = (): boolean => open;
				const db = postgresDatabaseCreate(pgClient);
				// piece-start: queue
				if (inbox && !(await queueInboxInsert(pgClient, inbox))) {
					return ok(undefined) as Result<T, E>;
				}
				// A Model's Events port, publishing on this transaction's connection.
				const eventsCreate = <M extends Record<string, unknown>>() =>
					transactionPortsGuard(events.publisherCreate<M>(pgClient), isOpen);
				// piece-end: queue
				try {
					return await work({
						barRepository: transactionPortsGuard(
							barRepositoryPostgresCreate(db),
							isOpen,
						),
						// piece-start: queue
						fooEvents: eventsCreate<FooEventMap>(),
						// piece-end: queue
						fooRepository: transactionPortsGuard(
							fooRepositoryPostgresCreate(db),
							isOpen,
						),
						// wiring: transaction-ports
					});
				} finally {
					open = false;
				}
			},
		});
	}) as FooTransaction;
