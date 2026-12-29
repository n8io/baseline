import { describe, expect, it } from "vitest";
import { prSizeCount } from "../apps/app/scripts/pr-size-count.ts";

const file = (path: string, added: number) => ({ added, deleted: 0, path });

describe("pr-size", () => {
	it("ignores the Template's generated files at their paths from baseline's root", () => {
		expect(
			prSizeCount([
				file("apps/app/clients/sdk/openapi.json", 2000),
				file("apps/app/src/env.d.ts", 100),
				file("packages/queue/CHANGELOG.md", 800),
				file("scripts/a.ts", 7),
			]),
		).toBe(7);
	});
});
