import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { migrationLintCheck } from "./migration-lint-check.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./migration-lint.ts", "./migration-lint-samples/*.sql"], {
	query: "?raw",
});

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
			"constraint-unique",
			"set-not-null",
			"column-type",
			"column-type",
			"truncate",
		]);
	});

	it("finds a primary key added to an existing table", () => {
		expect(
			migrationLintCheck('ALTER TABLE "foo"."f" ADD PRIMARY KEY ("id");').map(
				(finding) => finding.rule,
			),
		).toEqual(["constraint-unique"]);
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

	it("leaves the new rules alone on a table the migration creates", () => {
		expect(
			rulesOf(
				`CREATE TABLE "foo"."baz" ("id" uuid, "a" text);\nALTER TABLE "foo"."baz" ADD CONSTRAINT "u" UNIQUE("a");\nALTER TABLE "foo"."baz" ALTER COLUMN "a" SET NOT NULL;\nALTER TABLE "foo"."baz" ALTER COLUMN "a" SET DATA TYPE varchar(9);\nTRUNCATE "foo"."baz";`,
			),
		).toEqual([]);
	});

	it("honours an allow line for each new rule", () => {
		expect(
			rulesOf(
				`-- migration-lint-allow: column-type the table has 5 rows\nALTER TABLE "foo"."bar" ALTER COLUMN "at" SET DATA TYPE timestamptz(3);`,
			),
		).toEqual([]);
	});

	it("accepts a unique constraint on an existing index and a dropped NOT NULL", () => {
		expect(
			rulesOf(
				`ALTER TABLE "foo"."bar" ADD CONSTRAINT "u" UNIQUE USING INDEX "i";\nALTER TABLE "foo"."bar" ALTER COLUMN "a" DROP NOT NULL;`,
			),
		).toEqual([]);
	});

	it("flags a truncate that names an existing table after a new one", () => {
		expect(
			rulesOf(
				`CREATE TABLE "foo"."baz" ("id" uuid);\nTRUNCATE TABLE "foo"."baz", "foo"."bar" CASCADE;`,
			),
		).toEqual(["truncate"]);
	});

	const add = `ALTER TABLE "foo"."bar" ADD CONSTRAINT "c" CHECK ("text" <> '') NOT VALID;`;
	const validate = `ALTER TABLE "foo"."bar" VALIDATE CONSTRAINT "c";`;

	it("flags a VALIDATE that ships with its ADD", () => {
		expect(rulesOf(`${add}\n${validate}`)).toEqual(["validate-same-release"]);
		expect(
			migrationLintCheck(validate, [add]).map((finding) => finding.rule),
		).toEqual(["validate-same-release"]);
	});

	it("accepts a VALIDATE whose ADD shipped before, or on a table the set creates", () => {
		expect(rulesOf(validate)).toEqual([]);
		expect(
			migrationLintCheck(validate, [
				`ALTER TABLE "foo"."other" ADD CONSTRAINT "c" CHECK (true) NOT VALID;`,
			]),
		).toEqual([]);
		expect(
			migrationLintCheck(validate, [`CREATE TABLE "foo"."bar" ();\n${add}`]),
		).toEqual([]);
	});

	it("gives a fix with each finding", () => {
		expect(migrationLintCheck(`DELETE FROM "foo"."bar";`)[0]?.fix).toContain(
			"WHERE",
		);
	});
});

describe("migration-lint command", () => {
	const run = (...files: string[]) => {
		try {
			execFileSync("node", ["scripts/migration-lint.ts", ...files], {
				encoding: "utf8",
				stdio: "pipe",
			});
			return 0;
		} catch (error) {
			return (error as { status: number }).status;
		}
	};

	it("exits 1 on the destructive sample", () => {
		expect(run("scripts/migration-lint-samples/destructive.sql")).toBe(1);
	});

	it("fails a VALIDATE given with the file that adds its constraint", () => {
		const validate = "scripts/migration-lint-samples/validate.sql";
		expect(run(validate)).toBe(0);
		expect(run("scripts/migration-lint-samples/not-valid.sql", validate)).toBe(
			1,
		);
	});
});
