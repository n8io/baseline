import { describe, expect, it } from "vitest";
import { prSizeCount } from "./pr-size-count.ts";
import { prSizeLimit } from "./pr-size-limit.ts";

const file = (
	path: string,
	added: number,
	deleted = 0,
	created: boolean | null = null,
) => ({
	added,
	created,
	deleted,
	path,
});

describe("pr-size", () => {
	it("counts added and deleted lines", () => {
		expect(prSizeCount([file("src/a.ts", 10, 5), file("docs/b.md", 3)])).toBe(
			18,
		);
	});

	it("ignores lockfiles, changelogs, changesets and generated files", () => {
		expect(
			prSizeCount([
				file("pnpm-lock.yaml", 9000),
				file("CHANGELOG.md", 800),
				file("packages/queue/CHANGELOG.md", 800),
				file(".changeset/quiet-owls-sing.md", 40),
				file("clients/sdk/openapi.json", 2000),
				file("src/env.d.ts", 100),
				file("docs/diagram.svg", 500),
				file("scripts/a.ts", 7),
			]),
		).toBe(7);
	});

	it("puts the limit at 1,500, so a synthetic over-budget diff fails", () => {
		expect(prSizeLimit).toBe(1500);
		expect(prSizeCount([file("scripts/a.ts", 1501)]) > prSizeLimit).toBe(true);
		expect(prSizeCount([file("scripts/a.ts", 1500)]) > prSizeLimit).toBe(false);
	});

	it("ignores what context-create, model-create and codegen add, not hand-written code", () => {
		expect(
			prSizeCount([
				file(
					"src/contexts/billing/adapters/outbound/kid-table.ts",
					400,
					0,
					true,
				),
				file(
					"src/contexts/billing/application/kid-create.test.ts",
					300,
					0,
					true,
				),
				file("src/contexts/billing/domain/errors.ts", 50, 0, true),
				file("src/ui/routes/kid-list.tsx", 200, 0, true),
				file(
					"migrations/20261220101010_billing_create/migration.sql",
					28,
					0,
					true,
				),
				file(
					"migrations/20261220101010_billing_create/snapshot.json",
					621,
					0,
					true,
				),
				file("src/contexts/billing/application/kid-refund.ts", 7, 0, true),
				file("src/contexts/billing/application/kid-create.ts", 11, 2, false),
			]),
		).toBe(20);
	});

	it("keeps counting a generated file's hand edits in a later pull request", () => {
		expect(
			prSizeCount([
				file("src/contexts/billing/adapters/outbound/kid-table.ts", 90, 10),
			]),
		).toBe(100);
	});
});
