import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { migrationLintCheck } from "./migration-lint-check.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"./migration-lint.ts",
		"./migration-lint-samples/*.sql",
		"../migrations/20261119002839_foo_bar_create/migration.sql",
	],
	{ query: "?raw" },
);

const rulesOf = (sql: string) =>
	migrationLintCheck(sql).map((finding) => finding.rule);

describe("migrationLintCheck", () => {
	it("flags every rule in the destructive sample", () => {
		const sample = readFileSync(
			new URL("migration-lint-samples/destructive.sql", import.meta.url),
			"utf8",
		);
		expect(rulesOf(sample)).toEqual([
			"not-null-no-default",
			"index-lock",
			"unbounded-write",
			"unbounded-write",
		]);
	});

	it("leaves a table the migration creates alone", () => {
		expect(
			rulesOf(
				`CREATE TABLE "foo"."baz" ("id" uuid PRIMARY KEY);--> statement-breakpoint\nCREATE INDEX "baz_id_idx" ON "foo"."baz" ("id");--> statement-breakpoint\nALTER TABLE "foo"."baz" ADD COLUMN "n" integer NOT NULL;`,
			),
		).toEqual([]);
	});

	it("accepts a bounded write, a default and a nullable column", () => {
		expect(
			rulesOf(
				`ALTER TABLE "foo"."foo" ADD COLUMN "a" integer NOT NULL DEFAULT 0;\nALTER TABLE "foo"."foo" ADD COLUMN "b" text;\nUPDATE "foo"."foo" SET "b" = 'x' WHERE "a" = 0;\nDELETE FROM "foo"."bar" WHERE "id" = $1;`,
			),
		).toEqual([]);
	});

	it("ignores a rule in a comment and a statement keyword in a string", () => {
		expect(
			rulesOf(
				`-- UPDATE "foo"."foo" SET a = 1;\nINSERT INTO "foo"."foo" ("name") VALUES ('DELETE FROM x');`,
			),
		).toEqual([]);
	});

	it("honours an allow line with a reason and not one without", () => {
		const statement = `CREATE INDEX "i" ON "foo"."foo" ("name");`;
		expect(
			rulesOf(
				`-- migration-lint-allow: index-lock table has 50 rows\n${statement}`,
			),
		).toEqual([]);
		expect(
			rulesOf(`-- migration-lint-allow: index-lock\n${statement}`),
		).toEqual(["index-lock"]);
	});

	it("flags a constraint that scans the table and accepts NOT VALID", () => {
		expect(
			rulesOf(
				`ALTER TABLE "foo"."bar" ADD CONSTRAINT "c" CHECK ("text" <> '');`,
			),
		).toEqual(["constraint-validate"]);
		expect(
			rulesOf(
				`ALTER TABLE "foo"."bar" ADD CONSTRAINT "c" CHECK ("text" <> '') NOT VALID;`,
			),
		).toEqual([]);
	});

	it("gives a fix with each finding", () => {
		expect(migrationLintCheck(`DELETE FROM "foo"."bar";`)[0]?.fix).toContain(
			"WHERE",
		);
	});
});

describe("migration-lint command", () => {
	const run = (file: string) => {
		try {
			execFileSync("node", ["scripts/migration-lint.ts", file], {
				encoding: "utf8",
				stdio: "pipe",
			});
			return 0;
		} catch (error) {
			return (error as { status: number }).status;
		}
	};

	it("exits 1 on the destructive sample and 0 on an existing migration", () => {
		expect(run("scripts/migration-lint-samples/destructive.sql")).toBe(1);
		expect(run("migrations/20261119002839_foo_bar_create/migration.sql")).toBe(
			0,
		);
	});
});
