import { describe, expect, it } from "vitest";
import { prSizeCount } from "../apps/app/scripts/pr-size-count.ts";
import { prSizeExcluded } from "../scripts/pr-size-excluded.ts";

const file = (path: string, added: number) => ({ added, deleted: 0, path });

describe("pr-size", () => {
	it("ignores generated files under apps/app only", () => {
		expect(
			prSizeCount(
				[
					file("apps/app/clients/sdk/openapi.json", 2000),
					file("apps/app/src/env.d.ts", 100),
					file("clients/sdk/a.ts", 7),
					file("src/env.d.ts", 4),
				],
				prSizeExcluded,
			),
		).toBe(11);
	});
});
