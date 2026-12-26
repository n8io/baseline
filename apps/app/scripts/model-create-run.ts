import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { ModelField } from "./model-create-fields-parse.ts";
import {
	type ModelOption,
	modelOptions,
	optionPieces,
} from "./model-create-options.ts";
import { piecesRemovedFind } from "./pieces-signs.ts";
import { processRun } from "./process-run.ts";
import { camelFromKebab } from "./template-render-names.ts";
import {
	appIsMonorepo,
	templateFetch,
	templateJsonRead,
} from "./template-render-release.ts";
import { filesRead } from "./template-render-tree.ts";
import type { NameForms, TemplateFile } from "./template-render-types.ts";

// `lintOff` formats and sorts imports only: a context with no Model yet fails the lint
// (unused variables) until `model-create` adds one, so `context-create` must not fail on it.
export const filesFormat = ({
	appDirectory,
	lintOff,
	paths,
}: {
	appDirectory: string;
	lintOff?: boolean | null;
	paths: string[];
}): void => {
	// Formatting has a pass of its own before the lint: when one `check --write` does both,
	// useAwaitThenable refuses code it accepts once the file is formatted (Biome 2.6.11).
	// --only, not --linter-enabled=false, which Biome ignores in a config below another.
	const passes = [
		["lint", "--write", "--unsafe", "--only=correctness/noUnusedImports"],
		["check", "--write", "--only=source/organizeImports"],
		...(lintOff ? [] : [["check", "--write"]]),
	];
	for (const pass of passes) {
		processRun({
			command: "pnpm",
			args: ["exec", "biome", ...pass, ...paths],
			options: { cwd: appDirectory },
		});
	}
};

// Writes the files and reports which existed already.
export const filesWriteAll = ({
	appDirectory,
	files,
}: {
	appDirectory: string;
	files: TemplateFile[];
}): number => {
	const wired = files.filter((f) => existsSync(join(appDirectory, f.path)));
	for (const file of files) {
		const target = join(appDirectory, file.path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, file.text);
	}
	return wired.length;
};

// The options this Project can have: those whose piece it has not removed.
export const optionsAvailableFind = (appDirectory: string): ModelOption[] => {
	const removed = piecesRemovedFind(appDirectory);
	return modelOptions.filter((option) => {
		const piece = optionPieces[option];
		return piece === undefined || !removed.includes(piece);
	});
};

// The refusal for options this Project cannot have, or undefined.
export const modelOptionsRefusal = ({
	appDirectory,
	options,
}: {
	appDirectory: string;
	options: ModelOption[];
}): string | undefined => {
	const available = optionsAvailableFind(appDirectory);
	const missing = options.find((option) => !available.includes(option));
	return missing === undefined
		? undefined
		: `--${missing} needs the ${optionPieces[missing]} piece, which this Project removed`;
};

// What to do after a model-create, for the options used.
export const modelNextStepsText = ({
	model,
	context,
	fields = [],
	migrated,
	options,
	shared,
}: {
	model: NameForms;
	context: string;
	fields?: readonly ModelField[];
	// Whether a migration already creates the Model's table.
	migrated: boolean;
	options: ModelOption[] | null;
	shared?: boolean | null;
}): string => {
	const folder = `src/contexts/${context}`;
	const name = model.kebab;
	const has = (option: ModelOption) =>
		options === null || options.includes(option);
	const steps = [
		`Edit the Model in ${folder}/domain/${name}.ts and its table in ${folder}/adapters/outbound/${name}-table.ts; give it its own model functions there, and delete the Use cases and API operations it does not need.`,
		`${shared ? "Every signed-in person can read every row" : "Get and list answer only the rows the caller created"}: ${camelFromKebab(name)}ReadOwner in ${folder}/domain/${name}.ts decides who sees what.`,
		...(migrated
			? []
			: [
					`pnpm codegen --name ${name.replaceAll("-", "_")}_create writes its migration.`,
				]),
		...(has("schedule")
			? [
					`Change or delete the stale-archive Schedule in ${folder}/adapters/inbound/${name}-schedule.ts.`,
				]
			: []),
		...(has("seed")
			? [
					`Seed what development needs in ${folder}/adapters/inbound/${name}-seed.ts.`,
				]
			: []),
		...(has("pages")
			? [
					`Change the pages in src/ui/routes/${name}-list.tsx and ${name}-detail.tsx.`,
					...(fields.length === 0
						? []
						: [
								"When these pages are the app's first, change the browser tests in test/e2e/, which fill a Name field.",
							]),
				]
			: []),
		"Business model functions, Event handlers and sagas are yours to write: docs/agents/context-create.md.",
	];
	return ["Next:", ...steps.map((step, k) => `  ${k + 1}. ${step}`)].join("\n");
};

// Whether a migration in migrations/ already creates the Model's table.
export const modelHasMigration = ({
	model,
	appDirectory,
	context,
}: {
	model: NameForms;
	appDirectory: string;
	context: string;
}): boolean => {
	const folder = join(appDirectory, "migrations");
	if (!existsSync(folder)) return false;
	const table = `CREATE TABLE "${context.replaceAll("-", "_")}"."${model.kebab.replaceAll("-", "_")}"`;
	return readdirSync(folder, { withFileTypes: true }).some(
		(d) =>
			d.isDirectory() &&
			existsSync(join(folder, d.name, "migration.sql")) &&
			readFileSync(join(folder, d.name, "migration.sql"), "utf8").includes(
				table,
			),
	);
};

// Runs pnpm check and pnpm test in the Project. When one fails it returns what to print, the
// output and a closing line; undefined when both pass.
export const modelChecksRun = ({
	appDirectory,
	command,
}: {
	appDirectory: string;
	command: string;
}): string | undefined => {
	try {
		// New routes make the committed SDK stale, and CI's check job fails on a stale SDK.
		const sdk = existsSync(join(appDirectory, "clients/sdk/package.json"));
		// A new table makes docs/schema.md stale, and its test fails on one. Formatting comes before
		// check, so drift in CONTEXT-MAP.md or a generated file is not reported as a failure.
		for (const script of [
			"format",
			...(sdk ? ["sdk-generate"] : []),
			"schema-doc",
			"check",
			"test",
		]) {
			processRun({
				command: "pnpm",
				args: ["run", script],
				options: { cwd: appDirectory },
			});
		}
	} catch (error) {
		const { message, stdout } = error as Error & { stdout?: string };
		return `${stdout ?? ""}${message}\n${command}: the new code does not pass check or unit tests yet`;
	}
	return undefined;
};

// The template the Project's files come from: this checkout in the monorepo, else its release.
export const templateOf = (appDirectory: string): TemplateFile[] =>
	appIsMonorepo(appDirectory)
		? filesRead(appDirectory)
		: templateFetch(templateJsonRead(appDirectory).release);
