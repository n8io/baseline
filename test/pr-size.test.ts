import { describe, expect, it } from "vitest";
import { prSizeCount } from "../scripts/pr-size-count.ts";
import { prSizeLimit } from "../scripts/pr-size-limit.ts";

const file = (path: string, added: number, deleted = 0) => ({
	added,
	deleted,
	path,
});

describe("pr-size", () => {
	it("counts added and deleted lines", () => {
		expect(
			prSizeCount([file("apps/app/src/a.ts", 10, 5), file("docs/b.md", 3)]),
		).toBe(18);
	});

	it("ignores lockfiles, changelogs, changesets and generated files", () => {
		expect(
			prSizeCount([
				file("pnpm-lock.yaml", 9000),
				file("packages/queue/CHANGELOG.md", 800),
				file(".changeset/quiet-owls-sing.md", 40),
				file("apps/app/clients/sdk/openapi.json", 2000),
				file("apps/app/src/env.d.ts", 100),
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
});
