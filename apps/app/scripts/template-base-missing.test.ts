import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gitRun } from "./process-run.ts";
import { templateBaseMissing } from "./template-base-missing.ts";

// The scripts this test runs, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	["./glossary-check*.ts", "./pr-size-*.ts", "./tests-weakened-*.ts"],
	{ query: "?raw" },
);

const base = "origin/main";
const oldTest = "expect(1).toBe(1);\n".repeat(2_000);

const commit = (directory: string, message: string) => {
	gitRun(directory, ["add", "-A"]);
	gitRun(directory, [
		"-c",
		"user.name=t",
		"-c",
		"user.email=t@t",
		"commit",
		"-qm",
		message,
	]);
};

// An old app on main with one test, and a branch that replaces it with a render.
const moveCreate = () => {
	const folder = mkdtempDisposableSync(join(tmpdir(), "template-base-"));
	const directory = folder.path;
	gitRun(directory, ["init", "-q", "-b", "move"]);
	gitRun(directory, ["remote", "add", "origin", directory]);
	writeFileSync(join(directory, "old.test.ts"), oldTest);
	commit(directory, "Old app");
	mainMove(directory);
	gitRun(directory, ["rm", "-q", "old.test.ts"]);
	writeFileSync(
		join(directory, ".template.json"),
		JSON.stringify({ release: "30.0.0" }),
	);
	writeFileSync(
		join(directory, "CONTEXT.md"),
		"# App\n\n**Order**:\nAn order.\n_Avoid_: purchase\n",
	);
	writeFileSync(join(directory, "new.ts"), "// A purchase\n".repeat(2_000));
	commit(directory, "Move onto the Template");
	return folder;
};

// Makes origin/main the current commit, as merging the branch would.
const mainMove = (directory: string) =>
	gitRun(directory, ["update-ref", "refs/remotes/origin/main", "HEAD"]);

const scriptRun = (directory: string, args: string[]) => {
	const [script = "", ...rest] = args;
	try {
		const output = execFileSync(
			process.execPath,
			[join(import.meta.dirname, script), ...rest],
			{ cwd: directory, encoding: "utf8", stdio: "pipe" },
		);
		return { output, passed: true };
	} catch (error) {
		const { message, stdout } = error as Error & { stdout: string };
		return { output: `${message}\n${stdout}`, passed: false };
	}
};

describe("templateBaseMissing", () => {
	it("skips the pull request that moves an old app onto the Template", () => {
		using folder = moveCreate();
		expect(templateBaseMissing({ base, directory: folder.path })).toContain(
			"was never made from the Template",
		);
	});

	it("never skips again once that pull request is on main", () => {
		using folder = moveCreate();
		mainMove(folder.path);
		expect(templateBaseMissing({ base, directory: folder.path })).toBeNull();
	});

	it("never skips again when main deletes .template.json and a branch adds it back", () => {
		using folder = moveCreate();
		const { path } = folder;
		gitRun(path, ["rm", "-q", ".template.json"]);
		commit(path, "Delete it");
		mainMove(path);
		writeFileSync(join(path, ".template.json"), "{}");
		expect(templateBaseMissing({ base, directory: path })).toBeNull();
	});

	it("does not skip a branch that is no render either", () => {
		using folder = moveCreate();
		gitRun(folder.path, ["rm", "-q", ".template.json"]);
		expect(templateBaseMissing({ base, directory: folder.path })).toBeNull();
	});

	it("does not skip when git cannot read the base", () => {
		using folder = moveCreate();
		expect(
			templateBaseMissing({ base: "origin/gone", directory: folder.path }),
		).toBeNull();
	});

	it("skips a Project with no remote yet", () => {
		using folder = moveCreate();
		gitRun(folder.path, ["remote", "remove", "origin"]);
		expect(templateBaseMissing({ base, directory: folder.path })).toContain(
			"no remote yet",
		);
	});
});

describe.each([
	["glossary-check.ts", ["glossary-check.ts", "CONTEXT.md"]],
	["pr-size-run.ts", ["pr-size-run.ts"]],
	["tests-weakened-run.ts", ["tests-weakened-run.ts"]],
])("%s", (_name, args) => {
	it("passes the pull request that moves an old app onto the Template, and says why", () => {
		using folder = moveCreate();
		const { output, passed } = scriptRun(folder.path, args);
		expect(output).toContain("was never made from the Template");
		expect(passed).toBe(true);
	});

	it("fails the same change once main is a Project", () => {
		using folder = moveCreate();
		const { path } = folder;
		// Main as a Project that still has the old test, then the same rewrite on a branch.
		gitRun(path, ["checkout", "-q", base]);
		writeFileSync(join(path, ".template.json"), "{}");
		commit(path, "Main is a Project");
		mainMove(path);
		gitRun(path, ["rm", "-q", "old.test.ts"]);
		gitRun(path, ["checkout", "-q", "move", "--", "new.ts", "CONTEXT.md"]);
		commit(path, "Rewrite");
		expect(scriptRun(path, args).passed).toBe(false);
	});
});

describe("glossary-check.ts on a Template upgrade", () => {
	// Main as a Project on 30.0.0, then a branch that uses a word its glossary rules out.
	const wordAdd = (directory: string, release: string) => {
		mainMove(directory);
		writeFileSync(
			join(directory, ".template.json"),
			JSON.stringify({ release }),
		);
		writeFileSync(join(directory, "added.ts"), "// A purchase\n");
		commit(directory, "Add a word");
		return scriptRun(directory, ["glossary-check.ts", "CONTEXT.md"]);
	};

	it("passes when the branch moves to a newer release, whose words are the Template's", () => {
		using folder = moveCreate();
		const { output, passed } = wordAdd(folder.path, "30.1.0");
		expect(output).toContain("a Template upgrade");
		expect(passed).toBe(true);
	});

	it.each(["30.0.0", "29.0.0"])("still fails on release %s", (release) => {
		using folder = moveCreate();
		const { output, passed } = wordAdd(folder.path, release);
		expect(output).toContain('"purchase" is an alias of "Order"');
		expect(passed).toBe(false);
	});
});
