import type { ModelEdit } from "./model-create-edits.ts";
import {
	type ModelField,
	type ModelFieldKind,
	modelFieldKinds,
} from "./model-create-fields-parse.ts";

// The edits that turn Foo's `name`, unique and sortable, into the fields a Model is made with:
// the domain, the Use cases, the repositories and the API. In foo's names, before the rename.

type FieldTypes = { column: string; response: string; schema: string };

// A date is a calendar day with no time or zone, so it stays the text "2026-01-31" everywhere.
const fieldTypes: Record<ModelFieldKind, FieldTypes> = {
	boolean: {
		column: "boolean",
		response: "z.boolean()",
		schema: "z.boolean()",
	},
	date: { column: "date", response: "z.iso.date()", schema: "z.iso.date()" },
	number: {
		column: "doublePrecision",
		response: "z.number()",
		schema: "z.number()",
	},
	text: {
		column: "text",
		response: "z.string()",
		schema: "textSchema.trim().min(1).max(100)",
	},
};

const columnName = (name: string): string =>
	name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

const columnCreate = ({ kind, name }: ModelField): string => {
	const column = columnName(name);
	return `${fieldTypes[kind].column}(${column === name ? "" : `"${column}"`}).notNull()`;
};

// The listed fields a Model's domain file holds, in its order. A field with another schema is left
// out: it was not listed, or its rule was tightened by hand since.
export const modelFieldsSourceRead = (text: string): ModelField[] =>
	[...text.matchAll(/^\t([a-z][A-Za-z0-9]*): (.+),$/gm)].flatMap(
		([, name, schema]) => {
			const kind = modelFieldKinds.find((k) => fieldTypes[k].schema === schema);
			return kind === undefined || name === undefined ? [] : [{ kind, name }];
		},
	);

export const modelFieldsSourceEdits = (
	fields: readonly ModelField[],
): Record<string, readonly ModelEdit[]> => {
	const lines = (indent: string, line: (field: ModelField) => string) =>
		fields.map((field) => `${indent}${line(field)}\n`).join("");
	const columns = [...new Set(fields.map((f) => fieldTypes[f.kind].column))];
	return {
		"src/contexts/foo/adapters/inbound/foo-routes.ts": [
			{
				from: "\t\tname: z.string(),\n",
				to: lines("\t\t", (f) => `${f.name}: ${fieldTypes[f.kind].response},`),
			},
			{
				from: "{ name: Foo.shape.name })",
				to: `{\n${lines("\t\t", (f) => `${f.name}: Foo.shape.${f.name},`)}\t})`,
			},
			{
				from: "{ name: Foo.shape.name.optional() })",
				to: `{\n${lines("\t\t", (f) => `${f.name}: Foo.shape.${f.name}.optional(),`)}\t})`,
			},
			{
				from: "\tname: foo.name,\n",
				to: lines("\t", (f) => `${f.name}: foo.${f.name},`),
			},
			{
				from: '\t\t...httpErrorResponsesCreate(fooErrorStatus, ["FooNameTaken"]),\n',
				to: "",
			},
			{ from: '\t\t\t"FooNameTaken",\n', to: "" },
			{
				from: "\t\t\tif (!result.ok) return fooHttpErrorAnswer(c, result.error);\n\t\t\treturn c.json(fooResponse(result.value), 201, {",
				to: "\t\t\t// fooCreate has no expected errors; the branch stays so a new one fails type-checking.\n\t\t\tif (!result.ok) return result.error satisfies never;\n\t\t\treturn c.json(fooResponse(result.value), 201, {",
			},
		],
		"src/contexts/foo/adapters/outbound/foo-repository.memory.ts": [
			{ from: "FooNameTakenError, ", to: "" },
			{ lines: /^\tname: \{ kind: "text"/ },
			{ from: "the unique index on name, and copies", to: "copies" },
			{
				from: `	const nameTaken = (foo: Foo): boolean =>
		[...state.foos.values()].some(
			(other) => other.name === foo.name && other.id !== foo.id,
		);

`,
				to: "",
			},
			{ lines: /if \(nameTaken\(foo\)\)/ },
		],
		"src/contexts/foo/adapters/outbound/foo-repository.postgres.ts": [
			{ from: "\tpostgresErrorIsUniqueViolation,\n", to: "" },
			{ from: "FooNameTakenError, ", to: "" },
			{
				from: "\tname: row.name,\n",
				to: lines("\t", (f) => `${f.name}: row.${f.name},`),
			},
			{ lines: /^\tname: \{ column: foo\.name/ },
			{ all: true, from: "\t\ttry {\n", to: "" },
			{
				all: true,
				from: `		} catch (error) {
			if (postgresErrorIsUniqueViolation(error, "foo_name_key")) {
				return err(new FooNameTakenError(value.name));
			}
			throw error;
		}
`,
				to: "",
			},
		],
		"src/contexts/foo/adapters/outbound/foo-table.ts": [
			{
				from: "import {\n\tindex,\n",
				to: `import {\n${columns
					.filter((column) => column !== "text")
					.map((column) => `\t${column},\n`)
					.join("")}\tindex,\n`,
			},
			{ from: "import { isNull, sql }", to: "import { isNull }" },
			{ from: "\tuniqueIndex,\n", to: "" },
			{
				from: "\t\tname: text().notNull(),\n",
				to: lines("\t\t", (f) => `${f.name}: ${columnCreate(f)},`),
			},
			{ lines: /uniqueIndex\("foo_name_key"\)|index\("foo_name_c_id_idx"\)/ },
			{ lines: /The name sorts by byte/ },
		],
		"src/contexts/foo/application/foo-create.ts": [
			{
				from: 'import type { FooNameTakenError } from "../domain/errors.ts";\n',
				to: "",
			},
			{ from: "Result<Foo, FooNameTakenError>", to: "Result<Foo, never>" },
		],
		"src/contexts/foo/application/foo-update.ts": [
			{ from: "\ttype FooNameTakenError,\n", to: "" },
			{ lines: /^\t+\| FooNameTakenError$/ },
			{ all: true, from: "fooRename", to: "fooChange" },
			{ from: "\t\t\t\tname: input.name,\n", to: "\t\t\t\tchange: input,\n" },
			{ all: true, from: "renamed", to: "changed" },
		],
		"src/contexts/foo/domain/errors.ts": [
			{
				from: `export class FooNameTakenError extends Error {
	readonly type = "FooNameTaken";
	// Not \`name\`: that would shadow Error.name.
	readonly fooName: string;
	constructor(fooName: string) {
		super(\`A foo named \${fooName} already exists\`);
		this.fooName = fooName;
	}
}

`,
				to: "",
			},
			{ from: "\t| FooNameTakenError\n", to: "" },
		],
		"src/contexts/foo/domain/foo.ts": [
			{
				from: "\tname: textSchema.trim().min(1).max(100),\n",
				to: lines("\t", (f) => `${f.name}: ${fieldTypes[f.kind].schema},`),
			},
			{
				from: "Foo.pick({ name: true })",
				to: `Foo.pick({\n${lines("\t", (f) => `${f.name}: true,`)}})`,
			},
			{
				from: "\tname: Foo.shape.name.optional(),\n",
				to: lines("\t", (f) => `${f.name}: Foo.shape.${f.name}.optional(),`),
			},
			{
				from: '["createdAt", "name", "updatedAt"]',
				to: '["createdAt", "updatedAt"]',
			},
			{
				from: '`["-updatedAt", "name"]` is newest change first, then name A to Z',
				to: '`["-updatedAt", "createdAt"]` is newest change first, then oldest foo',
			},
			{
				from: "\tname: input.name,\n",
				to: lines("\t", (f) => `${f.name}: input.${f.name},`),
			},
			{
				from: "export const fooRename = (",
				to: "// A field the change leaves out stays as it is.\nexport const fooChange = (",
			},
			{
				from: "{ actor, name, now }: { actor: Actor; name?: string | undefined; now: Date },",
				to: '{\n\t\tactor,\n\t\tchange,\n\t\tnow,\n\t}: { actor: Actor; change: Omit<FooUpdateInput, "fooId">; now: Date },',
			},
			{
				from: "name: name ?? foo.name, updatedAt: now })",
				to: `\n${lines("\t\t\t\t", (f) => `${f.name}: change.${f.name} ?? foo.${f.name},`)}\t\t\t\tupdatedAt: now,\n\t\t\t})`,
			},
			{ from: "a rename or an archive", to: "a changed field or an archive" },
		],
		"src/contexts/foo/domain/repositories.ts": [
			{
				from: "import type { FooNameTakenError, FooNotFoundError }",
				to: "import type { FooNotFoundError }",
			},
			{
				from: "FooRepositoryInsertError = FooNameTakenError",
				to: "FooRepositoryInsertError = never",
			},
			{ from: "FooNameTakenError | FooNotFoundError", to: "FooNotFoundError" },
		],
		"src/contexts/foo/foo-error-status.ts": [
			{ from: "\tFooNameTaken: 409,\n", to: "" },
		],
	};
};
