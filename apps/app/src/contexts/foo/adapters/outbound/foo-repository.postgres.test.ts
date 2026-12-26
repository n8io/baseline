import {
	postgresDatabaseCreate,
	postgresPoolCreate,
} from "@n8io/baseline-postgres";
import { queueCreate, queueEventsCreate } from "@n8io/baseline-queue";
import { afterAll } from "vitest";
import { integrationDatabaseCreate } from "../../../../../test/integration/integration-database.ts";
import { fooInputNth } from "../../testing/foo-input.ts";
import { fooRepositoryContract } from "./foo-repository.contract.ts";
import { fooRepositoryPostgresCreate } from "./foo-repository.postgres.ts";
import { fooTransactionPostgresCreate } from "./foo-transaction.postgres.ts";

const closes: (() => Promise<void>)[] = [];
const drops: (() => Promise<void>)[] = [];

afterAll(async () => {
	for (const close of closes) await close();
	// Every DROP DATABASE waits for a checkpoint; drops that wait together share one.
	await Promise.all(drops.map((drop) => drop()));
});

// Fresh, empty, migrated database per call.
fooRepositoryContract(async () => {
	const { databaseUrl, drop } = await integrationDatabaseCreate();
	const pgPool = postgresPoolCreate({ databaseUrl, max: 4 });
	closes.push(() => pgPool.end());
	drops.push(drop);
	// piece-start: queue
	const queue = await queueCreate({ pgPool, role: "publisher" });
	closes.unshift(() => queue.close());
	// piece-end: queue
	return {
		fooReadRepository: fooRepositoryPostgresCreate(
			postgresDatabaseCreate(pgPool),
		),
		fooTransaction: fooTransactionPostgresCreate(
			pgPool,
			// piece-start: queue
			queueEventsCreate(queue),
			// piece-end: queue
		),
	};
}, fooInputNth);
