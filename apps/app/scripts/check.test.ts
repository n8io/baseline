import { describe, expect, it } from "vitest";
import { checksPlanCreate, checksRun } from "./check.ts";

const ran = async (failing: string[]) => {
	const commands: string[] = [];
	const statusOf = ({ command }: { command: string }): number => {
		commands.push(command);
		return failing.includes(command) ? 1 : 0;
	};
	const result = await checksRun({
		checkRun: async (step) => statusOf(step),
		generatorRun: statusOf,
		plan: checksPlanCreate({ uiIs: true }),
	});
	return { commands, ...result };
};

describe("check", () => {
	it("reports Biome and tsc failures from one run", async () => {
		expect(await ran(["biome", "tsc"])).toEqual({
			commands: ["varlock", "react-router", "biome", "tsc"],
			failed: ["biome", "tsc"],
		});
	});

	it("runs tsc after Biome fails", async () => {
		const { commands, failed } = await ran(["biome"]);
		expect(failed).toEqual(["biome"]);
		expect(commands).toContain("tsc");
	});

	it("runs tsc while Biome runs", async () => {
		const biome = Promise.withResolvers<number>();
		const result = await checksRun({
			// Biome ends only once tsc has started, so one after the other never ends.
			checkRun: async ({ command }) => {
				if (command === "biome") return biome.promise;
				biome.resolve(0);
				return 0;
			},
			generatorRun: () => 0,
			plan: checksPlanCreate({ uiIs: true }),
		});
		expect(result.failed).toEqual([]);
	});

	it("stops at a failing generator", async () => {
		expect(await ran(["varlock"])).toEqual({
			commands: ["varlock"],
			failed: ["varlock"],
		});
	});

	it("skips route types when the Project has no UI", () => {
		expect(
			checksPlanCreate({ uiIs: false }).generators.map((step) => step.command),
		).toEqual(["varlock"]);
	});
});
