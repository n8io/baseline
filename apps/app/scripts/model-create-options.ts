import { type ModelEdit, modelEditsApply } from "./model-create-edits.ts";
import { modelSharedApply } from "./model-create-shared.ts";
import { pieceBlocksRemove } from "./pieces-markers.ts";
import { type Piece, pieces } from "./pieces-names.ts";
import type { TemplateFile } from "./template-render-types.ts";

// Pieces and options

// Foo's own files and its pages, with their unit tests.
export const copiedPaths = [
	/^src\/contexts\/foo\//,
	/^src\/ui\/routes\/foo-(list|detail)(\.test)?\.tsx?$/,
];
// home.tsx (the / redirect) and its test come back with the first Model that has pages,
// which it redirects to.
export const homePaths = new Set([
	"src/ui/routes/home.tsx",
	"src/ui/routes/home.test.ts",
]);

// The template as a Project that removed those pieces would have it.
export const templateWithoutPieces = (
	template: TemplateFile[],
	removed: Piece[],
): TemplateFile[] =>
	template
		.filter(
			(file) =>
				!removed.some((piece) =>
					(pieces[piece].template?.paths ?? []).some((r) => r.test(file.path)),
				),
		)
		.map((file) => ({
			path: file.path,
			text: removed.reduce((text, piece) => {
				const lines = pieces[piece].template?.lines;
				return pieceBlocksRemove(
					lines === undefined ? text : text.replace(lines, ""),
					piece,
				);
			}, file.text),
		}));

// The options --bare leaves out unless named. analytics, cache and live are pieces too, so foo marks
// their lines with piece blocks; schedule and seed mark theirs with model-create-start: <option> /
// model-create-end: <option> blocks. Each option is whole files plus those blocks, plus its lines at
// the wiring markers wiringOptionOf names. `piece` is the piece an option needs installed.
export const modelOptions = [
	"analytics",
	"cache",
	"live",
	"pages",
	"schedule",
	"seed",
] as const;
export type ModelOption = (typeof modelOptions)[number];

export const optionPieces: Record<ModelOption, Piece | undefined> = {
	analytics: "analytics",
	cache: "cache",
	live: "live",
	pages: "ui",
	schedule: "queue",
	seed: undefined,
};

const optionPaths: Record<ModelOption, RegExp[]> = {
	analytics: [],
	cache: [],
	live: [],
	pages: [/^src\/ui\/routes\/(foo-(list|detail)|home)(\.test)?\.tsx?$/],
	schedule: [
		/^src\/contexts\/foo\/(adapters\/inbound\/foo-schedule|application\/foo-stale-archive(-queue)?)(\.postgres)?(\.test)?\.ts$/,
	],
	seed: [/^src\/contexts\/foo\/adapters\/inbound\/foo-seed(\.test)?\.ts$/],
};

// What a Model made without an option drops from a file the option shares.
const optionLeftOutEdits: Partial<
	Record<ModelOption, Record<string, ModelEdit[]>>
> = {
	schedule: {
		"src/contexts/foo/adapters/outbound/foo-table.postgres.test.ts": [
			{ block: 'describe("foo table stale index"' },
		],
		"src/contexts/foo/adapters/outbound/foo-table.ts": [
			{
				from: `		// The unarchived foos by age, which the stale archive reads without walking the archived ones.
		index("foo_updated_at_unarchived_idx")
			.on(t.updatedAt)
			.where(isNull(t.archivedAt)),
`,
				to: "",
			},
		],
	},
};

// Drops the drizzle-orm names a file no longer calls once an option's blocks are gone.
const drizzleImportsPrune = (text: string): string =>
	text.replace(
		/^import \{ ([^}]*) \} from "drizzle-orm";\n/m,
		(line: string, names: string) => {
			const rest = text.replace(line, "");
			const used = names
				.split(", ")
				.filter((name) => new RegExp(`\\b${name}[(\`]`).test(rest));
			return used.length > 0
				? `import { ${used.join(", ")} } from "drizzle-orm";\n`
				: "";
		},
	);

// The option a wiring line belongs to, from the file and the marker below it.
export const wiringOptionOf = ({
	marker,
	path,
}: {
	marker: string;
	path: string;
}): ModelOption | undefined => {
	const name = /wiring: ([a-z-]+)/.exec(marker)?.[1];
	if (name === "schedules" || name === "schedule-definitions")
		return "schedule";
	if (name === "seeds" || (path === "src/seed.ts" && name === "scopes")) {
		return "seed";
	}
	if (path.startsWith("src/ui/")) return "pages";
	return undefined;
};

// Drops every block from a `model-create-start: <option>` line through its end line.
const optionBlocksRemove = (text: string, option: ModelOption): string =>
	text.replaceAll(
		new RegExp(
			`^[ \\t]*// model-create-start: ${option}\\n[\\s\\S]*?^[ \\t]*// model-create-end: ${option}\\n`,
			"gm",
		),
		"",
	);

// Foo's own files as a Model with only some options has them. The option markers never reach a
// Project: they are for model-create alone.
export const optionsApply = ({
	files,
	optionsLeftOut,
	shared,
}: {
	files: TemplateFile[];
	optionsLeftOut: ModelOption[];
	// Whether every signed-in Actor reads the Model's rows, not only their owner.
	shared?: boolean | null;
}): TemplateFile[] =>
	templateWithoutPieces(
		(shared ? modelSharedApply(files) : files).filter(
			(file) =>
				!optionsLeftOut.some((option) =>
					optionPaths[option].some((r) => r.test(file.path)),
				),
		),
		optionsLeftOut.flatMap((option) => {
			const piece = optionPieces[option];
			return piece === option ? [piece] : [];
		}),
	).map((file) => {
		const text = optionsLeftOut
			.reduce((text, option) => {
				const edited = modelEditsApply(
					{ path: file.path, text },
					{
						edits: optionLeftOutEdits[option]?.[file.path] ?? [],
						option: `leaving --${option} out`,
					},
				);
				return optionBlocksRemove(edited.text, option);
			}, file.text)
			.replaceAll(/^[ \t]*\/\/ model-create-(start|end): [a-z-]+\n/gm, "");
		const edited = optionsLeftOut.some(
			(option) => optionLeftOutEdits[option]?.[file.path],
		);
		return {
			path: file.path,
			text: edited ? drizzleImportsPrune(text) : text,
		};
	});
