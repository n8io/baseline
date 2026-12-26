import type { ModelEdit } from "./model-create-edits.ts";
import type {
	ModelField,
	ModelFieldKind,
} from "./model-create-fields-parse.ts";

// The same for Foo's tests: the example input gets the fields, and the tests of a unique or
// sortable name go, or test one of the fields instead. In foo's names, before the rename.

// The nth example value differs from the one before it.
const exampleNth: Record<ModelFieldKind, (name: string) => string> = {
	boolean: () => "n % 2 === 0",
	date: () => "new Date(Date.UTC(2026, 0, n + 1)).toISOString().slice(0, 10)",
	number: () => "n",
	text: (name) => `\`${name} \${n}\``,
};

const formValue = ({ kind, name }: ModelField): string => {
	if (kind === "boolean") return `...(input.${name} ? { ${name}: "on" } : {}),`;
	return kind === "number"
		? `${name}: String(input.${name}),`
		: `${name}: input.${name},`;
};

export const modelFieldsTestsEdits = (
	fields: readonly ModelField[],
): Record<string, readonly ModelEdit[]> => {
	const text = fields.find((field) => field.kind === "text")?.name;
	// An empty checkbox means no, so only the other fields can be left empty by mistake.
	const required = fields.find((field) => field.kind !== "boolean")?.name;
	return {
		"src/contexts/foo/adapters/inbound/foo-routes.test.ts": [
			{ block: 'it("answers a duplicate name with a 409 problem"' },
			{ block: 'it("answers 409 FooNameTaken"' },
			...(text === undefined
				? [{ block: 'it("rejects a NUL in the name' }]
				: [
						{ from: "a NUL in the name", to: `a NUL in ${text}` },
						{ from: "on create and rename", to: "on create and update" },
						{
							all: true,
							from: '{ name: "a\\0b" }',
							to: `{ ...fooInput, ${text}: "a\\0b" }`,
						},
						{ all: true, from: "renamed", to: "updated" },
					]),
		],
		"src/contexts/foo/adapters/outbound/foo-repository-list.contract.ts": [
			{
				from: `			await firstPageExpect(
				["name", "-createdAt"],
				fooRepositoryTestListHostileName,
			);
`,
				to: "",
			},
			{ lines: /^\t{4}\[.*"-?name".*\],$/ },
			{ lines: /^\tfooRepositoryTestListHostileName,$/ },
		],
		"src/contexts/foo/adapters/outbound/foo-repository-test-list.ts": [
			{
				from: `// Mixed case: byte order (COLLATE "C") differs from a locale's.
const names = [
	"Delta",
	"alpha",
	"Charlie",
	"bravo",
	"Echo",
	"Foxtrot",
	"golf",
	"Hotel",
];

`,
				to: "",
			},
			{ from: '\tname: names[index] ?? "",\n', to: "" },
			{ from: "\tname: (foo: Foo) => foo.name,\n", to: "" },
			{ from: "Sorts of two and three fields", to: "Sorts of two fields" },
			{ lines: /^\t\[.*"-?name".*\],$/ },
			{
				from: `

// The same for the sorts \`["name", "-createdAt"]\`, a text and a date.
export const fooRepositoryTestListHostileName = (id: string | undefined) => {
	const kinds = ["text", "date"];
	const sort = ["name", "-createdAt"];
	const day1 = "2026-01-01T00:00:00.000Z";
	return [
		encode({ id, kinds: ["date", "text"], sort, values: [day1, "Alpha"] }),
		encode({ id, kinds, sort, values: [1, day1] }),
		encode({ id, kinds, sort, values: ["Alpha", 1] }),
		encode({ id, kinds, sort, values: ["Al\\0pha", day1] }),
	];
};`,
				to: "",
			},
		],
		"src/contexts/foo/adapters/outbound/foo-repository.contract.ts": [
			{ block: 'describe("names"' },
			{ from: "FooNameTakenError, ", to: "" },
		],
		"src/contexts/foo/adapters/outbound/foo-table.postgres.test.ts": [
			{ lines: /foo_name_c_id_idx/ },
		],
		"src/contexts/foo/adapters/outbound/foo-transaction.postgres.test.ts": [
			{
				from: "nothing for a refused create, a forbidden delete",
				to: "nothing for a forbidden delete",
			},
			{
				from: "\t\tawait useCases.fooCreate(owner, fooInputNth(3));\n",
				to: "",
			},
		],
		"src/contexts/foo/application/foo-create.test.ts": [
			{
				from: 'import { FooNameTakenError } from "../domain/errors.ts";\n',
				to: "",
			},
			{ block: 'it("returns FooNameTakenError' },
		],
		"src/contexts/foo/application/foo-list.test.ts": [
			{
				from: `		for (const name of ["b", "a", "c"]) {
			await useCases.fooCreate(actor, { name });
		}
`,
				to: `		for (const n of [1, 2, 3]) {
			await useCases.fooCreate(actor, fooInputNth(n));
		}
`,
			},
			{
				from: 'import { FooListInput } from "../domain/foo.ts";\n',
				to: 'import { FooListInput } from "../domain/foo.ts";\nimport { fooInputNth } from "../testing/foo-input.ts";\n',
			},
			{ from: 'sort: ["name"]', to: 'sort: ["createdAt"]' },
			{
				from: 'items.map((foo) => foo.name)).toEqual(["a", "b"])',
				to: "items).toHaveLength(2)",
			},
		],
		"src/contexts/foo/application/foo-update.test.ts": [
			{ from: "\tFooNameTakenError,\n", to: "" },
			{ block: 'it("returns FooNameTakenError' },
		],
		"src/contexts/foo/application/foo-use-cases-analytics.test.ts": [
			{ block: 'it("tracks nothing when the create fails"' },
		],
		"src/contexts/foo/testing/foo-input.ts": [
			{
				// biome-ignore lint/suspicious/noTemplateCurlyInString: the Template's own line.
				from: "\tname: `foo ${n}`,\n",
				to: fields
					.map((f) => `\t${f.name}: ${exampleNth[f.kind](f.name)},\n`)
					.join(""),
			},
			{
				from: "\tname: input.name,\n",
				to: fields.map((f) => `\t${formValue(f)}\n`).join(""),
			},
		],
		"src/ui/routes/foo-detail.test.ts": [
			{ block: 'it("returns 409 for a taken name"' },
			...(required === undefined
				? [{ block: 'it("returns 400 for an empty name"' }]
				: [
						{ from: "an empty name", to: `an empty ${required}` },
						{
							from: 'form: { intent: "update", name: "" }',
							to: `form: { intent: "update", ...fooInputForm(fooInputOther), ${required}: "" }`,
						},
						{ from: '{ name: "" }', to: `{ ${required}: "" }` },
					]),
		],
		"src/ui/routes/foo-list.test.ts": [
			{ block: 'it("returns 409 for a duplicate name"' },
			...(required === undefined
				? [{ block: 'it("returns 400 with field errors' }]
				: [
						{ from: "an empty name", to: `an empty ${required}` },
						{
							from: 'postArgs(context, { name: "" })',
							to: `postArgs(context, { ...fooInputForm(input), ${required}: "" })`,
						},
						{ from: '{ name: "" }', to: `{ ${required}: "" }` },
						{ from: "name?: string[]", to: `${required}?: string[]` },
						{ from: "errors.name", to: `errors.${required}` },
					]),
		],
	};
};
