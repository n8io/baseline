import { spawn } from "node:child_process";
import { once } from "node:events";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { childEnvCreate } from "../../scripts/child-env.ts";
import { integrationDatabaseCreate } from "./integration-database.ts";

// `pnpm seed`: native TS with varlock through the preload alone.
const seedRun = async (databaseUrl: string): Promise<number | null> => {
	const child = spawn(
		"node",
		["--import", "varlock/auto-load", "src/seed.ts"],
		{
			env: childEnvCreate({
				APP_ENV: "development",
				CACHE_URL: "memory://",
				DATABASE_URL: databaseUrl,
			}),
			stdio: ["ignore", "ignore", "inherit"],
		},
	);
	const [code] = await once(child, "exit");
	return code as number | null;
};

const query = async (databaseUrl: string, text: string): Promise<string[]> => {
	const pgClient = new pg.Client({ connectionString: databaseUrl });
	await pgClient.connect();
	try {
		const { rows } = await pgClient.query<{ name: string }>(text);
		return rows.map((row) => row.name);
	} finally {
		await pgClient.end();
	}
};

const fooNames = (databaseUrl: string) =>
	query(databaseUrl, "SELECT name FROM foo.foo ORDER BY name");

// Rows as a seed leaves them. Each test spawns the seed once: a child boots the whole app, so two
// in a row take longer than a test's budget on a busy 2-CPU runner.
const foosInsert = (databaseUrl: string, names: string[]) =>
	query(
		databaseUrl,
		`INSERT INTO foo.foo (id, name, created_by, created_at, updated_at)
		 SELECT gen_random_uuid(), name, 'dev-seed', now(), now()
		 FROM unnest(ARRAY[${names.map((name) => `'${name}'`).join(", ")}]) AS name
		 RETURNING name`,
	);

describe("src/seed.ts on Postgres", () => {
	it("seeds an empty database and exits 0", async () => {
		await using database = await integrationDatabaseCreate();

		expect(await seedRun(database.databaseUrl)).toBe(0);
		expect(await fooNames(database.databaseUrl)).toEqual([
			"Alpha",
			"Beta",
			"Gamma",
		]);
	});

	it("seeds an already seeded database once more: exits 0 and adds nothing", async () => {
		await using database = await integrationDatabaseCreate();
		await foosInsert(database.databaseUrl, ["Alpha", "Beta", "Gamma"]);

		expect(await seedRun(database.databaseUrl)).toBe(0);
		expect(await fooNames(database.databaseUrl)).toEqual([
			"Alpha",
			"Beta",
			"Gamma",
		]);
	});

	it("tops up a half-seeded database", async () => {
		await using database = await integrationDatabaseCreate();
		await foosInsert(database.databaseUrl, ["Alpha", "Gamma"]);

		expect(await seedRun(database.databaseUrl)).toBe(0);
		expect(await fooNames(database.databaseUrl)).toEqual([
			"Alpha",
			"Beta",
			"Gamma",
		]);
	});
});
