import { beforeAll, describe, expect, it } from "vitest";
import { prSizeFileIsGenerated } from "./pr-size-file-is-generated.ts";
import { prSizeGeneratedShapes } from "./pr-size-generated.ts";
import {
	prSizeGeneratedPaths,
	prSizeGeneratedPathsTemplateIs,
} from "./pr-size-generated-paths.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"../**",
		"../**/.*",
		"../.*/**",
		"!../.git/**",
		"!../.react-router/**",
		"!**/*.md",
	],
	{ query: "?raw" },
);

describe.runIf(prSizeGeneratedPathsTemplateIs)(
	"prSizeGeneratedShapes and the generators",
	() => {
		let paths: string[] = [];
		beforeAll(() => {
			paths = prSizeGeneratedPaths();
		});

		it("recognizes every file context-create and model-create add", () => {
			expect(
				paths.filter((path) => !prSizeFileIsGenerated({ created: true, path })),
			).toEqual([]);
		});

		it("lists no shape the generators no longer write", () => {
			expect(
				prSizeGeneratedShapes.filter(
					(shape) =>
						!paths.some((path) =>
							prSizeFileIsGenerated({ created: true, path, shape }),
						),
				),
			).toEqual([]);
		});
	},
);
