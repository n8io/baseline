import {
	configDefaults,
	defineConfig,
	mergeConfig,
	type TestProjectInlineConfiguration,
} from "vitest/config";

// Base settings every Vitest config in this repo extends with mergeConfig. Stryker's in-place mode
// keeps the original files in `.stryker-tmp/`; Vitest must not collect those as tests too.
export const vitestShared = defineConfig({
	test: {
		exclude: [...configDefaults.exclude, "**/.stryker-tmp/**"],
		expect: { requireAssertions: true },
	},
});

// Splits a package's tests in two projects. `<service>` runs the files named `*.<service>.test.ts`
// with the globalSetup that starts the container; `unit` runs the rest and needs no Docker.
export const vitestProjectsCreate = (
	service: string,
	serviceTest: NonNullable<TestProjectInlineConfiguration["test"]>,
): TestProjectInlineConfiguration[] => [
	{
		extends: true,
		test: {
			exclude: [`src/**/*.${service}.test.ts`],
			include: ["src/**/*.test.ts"],
			name: "unit",
		},
	},
	{
		extends: true,
		test: {
			...serviceTest,
			include: [`src/**/*.${service}.test.ts`],
			name: service,
		},
	},
];

// A package's vitest.mutation.config.ts: Stryker runs the unit tests only. The `<service>` ones need
// Docker and the mutated files are not theirs.
export const vitestMutationConfigCreate = (service: string) =>
	mergeConfig(
		vitestShared,
		defineConfig({
			test: {
				exclude: [`src/**/*.${service}.test.ts`],
				include: ["src/**/*.test.ts"],
			},
		}),
	);
