import type { Actor } from "@n8io/baseline-authn";
import { type Id, idCreate } from "@n8io/baseline-id";
import { postgresDatabaseCreate } from "@n8io/baseline-postgres";
import { err } from "@n8io/baseline-result";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "../../../../test/integration/integration-database.ts";
import { type Connections, connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { bar } from "../adapters/outbound/bar-table.ts";
import { barsPerFooMax } from "../domain/bar.ts";
import { BarCapError } from "../domain/errors.ts";

// A Bar never outlives its Foo. No read through the interface can show a deleted foo's bars, so
// this one looks in the table.
const owner: Actor = { id: "owner", kind: "user", scopes: [] };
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

const barsCount = async (fooId: Id<"foo">): Promise<number> => {
	if (connections.database === "memory") throw new Error("needs Postgres");
	const rows = await postgresDatabaseCreate(connections.database)
		.select()
		.from(bar)
		.where(eq(bar.fooId, fooId));
	return rows.length;
};

describe("a foo's bars on Postgres", () => {
	it("go when their foo is deleted, and other foos' bars stay", async () => {
		const { useCases } = contextsCreate(connections).fooContext;
		const [gone, kept] = await Promise.all(
			["gone", "kept"].map(async (name) => {
				const created = await useCases.fooCreate(owner, { name });
				if (!created.ok) throw created.error;
				await useCases.barCreate(owner, {
					fooId: created.value.id,
					text: name,
				});
				return created.value.id;
			}),
		);
		if (!gone || !kept) throw new Error("setup");

		expect(await useCases.fooDelete(owner, { fooId: gone })).toEqual({
			ok: true,
			value: undefined,
		});

		expect(await barsCount(gone)).toBe(0);
		expect(await barsCount(kept)).toBe(1);
	});
});

describe("a foo's bars at the cap on Postgres", () => {
	it("refuse bar 1001, and go with the foo when it is deleted", async () => {
		if (connections.database === "memory") throw new Error("needs Postgres");
		const { useCases } = contextsCreate(connections).fooContext;
		const created = await useCases.fooCreate(owner, { name: "full" });
		if (!created.ok) throw created.error;
		const fooId = created.value.id;
		await postgresDatabaseCreate(connections.database)
			.insert(bar)
			.values(
				Array.from({ length: barsPerFooMax }, (_, n) => ({
					createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, n)),
					createdBy: owner.id,
					fooId,
					id: idCreate("bar"),
					text: `bar ${n}`,
				})),
			);

		const refused = await useCases.barCreate(owner, { fooId, text: "1001" });
		const deleted = await useCases.fooDelete(owner, { fooId });

		expect(refused).toEqual(
			err(new BarCapError({ fooId, max: barsPerFooMax })),
		);
		expect(deleted).toEqual({ ok: true, value: undefined });
		expect(await barsCount(fooId)).toBe(0);
	});
});

describe("two bar creates at the last place on Postgres", () => {
	it("let exactly one in", async () => {
		if (connections.database === "memory") throw new Error("needs Postgres");
		const { useCases } = contextsCreate(connections).fooContext;
		const created = await useCases.fooCreate(owner, { name: "almost" });
		if (!created.ok) throw created.error;
		const fooId = created.value.id;
		await postgresDatabaseCreate(connections.database)
			.insert(bar)
			.values(
				Array.from({ length: barsPerFooMax - 1 }, (_, n) => ({
					createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, n)),
					createdBy: owner.id,
					fooId,
					id: idCreate("bar"),
					text: `bar ${n}`,
				})),
			);

		const results = await Promise.all([
			useCases.barCreate(owner, { fooId, text: "a" }),
			useCases.barCreate(owner, { fooId, text: "b" }),
		]);

		expect(results.filter((result) => result.ok)).toHaveLength(1);
		expect(await barsCount(fooId)).toBe(barsPerFooMax);
	});
});
