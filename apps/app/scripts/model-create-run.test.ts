import {
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { filesFormat } from "./model-create-run.ts";

// Reads and runs no file of the app, only its imports and a temporary folder.

// An app in a monorepo, as this one is, with its Biome and one rule, which `text` breaks. Its
// biome.json sits below the root's, where Biome ignores --linter-enabled=false.
const setup = (text: string) => {
	const monorepo = mkdtempDisposableSync(join(tmpdir(), "files-format-"));
	const appDirectory = join(monorepo.path, "app");
	mkdirSync(appDirectory);
	symlinkSync(resolve("node_modules"), join(appDirectory, "node_modules"));
	const write = (path: string, content: string) =>
		writeFileSync(join(monorepo.path, path), content);
	write("biome.json", "{}\n");
	write("app/package.json", '{ "private": true }\n');
	write(
		"app/biome.json",
		JSON.stringify({
			linter: {
				rules: { correctness: { noUnusedFunctionParameters: "error" } },
			},
			root: false,
		}),
	);
	write("app/a.ts", text);
	return {
		appDirectory,
		read: () => readFileSync(join(appDirectory, "a.ts"), "utf8"),
		[Symbol.dispose]: () => monorepo.remove(),
	};
};

const unusedParameter = "export const a = (ports: string) =>   1;\n";
const formatted = "export const a = (ports: string) => 1;\n";

describe("filesFormat", () => {
	it("formats what context-create writes though a lint rule refuses it", () => {
		using project = setup(unusedParameter);

		filesFormat({
			appDirectory: project.appDirectory,
			lintOff: true,
			paths: ["a.ts"],
		});

		expect(project.read()).toBe(formatted);
	});

	it("reports what a lint rule refuses in what model-create writes", () => {
		using project = setup(unusedParameter);

		expect(() =>
			filesFormat({
				appDirectory: project.appDirectory,
				paths: ["a.ts"],
			}),
		).toThrow("noUnusedFunctionParameters");
	});
});
