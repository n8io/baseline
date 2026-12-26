import { idCreate } from "@n8io/baseline-id";
import { postgresDatabaseCreate } from "@n8io/baseline-postgres";
import { isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "../../../../test/integration/integration-database.ts";
import { type Connections, connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { foo } from "../adapters/outbound/foo-table.ts";
import { fooInputNth } from "../testing/foo-input.ts";
import { fooStaleArchiveBatch } from "./foo-stale-archive.ts";

let connections: Connections;
let drop: () => Promise<void>;

beforeAll(async () => {
	const database = await integrationDatabaseCreate();
	drop = database.drop;
	connections = await connectionsOpen({
		role: "publisher",
		urls: { cache: "memory://", database: database.databaseUrl },
	});
});

afterAll(async () => {
	for (const step of [...connections.intakes, ...connections.resources]) {
		await step.close();
	}
	await drop();
});

describe("fooStaleArchive on Postgres", () => {
	it("archives a backlog over several batches until none is left", async () => {
		if (connections.database === "memory") throw new Error("needs Postgres");
		const db = postgresDatabaseCreate(connections.database);
		const total = fooStaleArchiveBatch * 2 + 500;
		const old = new Date("2020-01-01T00:00:00.000Z");
		await db.insert(foo).values(
			Array.from({ length: total }, (_, n) => ({
				archivedAt: null,
				createdAt: old,
				createdBy: "owner",
				id: idCreate("foo"),
				...fooInputNth(n),
				updatedAt: old,
			})),
		);
		const { useCases } = contextsCreate(connections).fooContext;

		const result = await useCases.fooStaleArchive({
			id: "system",
			kind: "client",
			scopes: [],
		});

		expect(result).toEqual({ ok: true, value: total });
		expect(await db.select().from(foo).where(isNull(foo.archivedAt))).toEqual(
			[],
		);
	});
});
