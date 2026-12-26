import type { ModelEdit } from "./model-create-edits.ts";
import type { ModelField } from "./model-create-fields-parse.ts";

// The edits that turn the Name form, column and title of Foo's pages into the fields a Model is
// made with. In foo's names, before the rename.

// dueOn: "Due on", the text of the field's label and column.
const fieldLabel = (name: string): string => {
	const words = name.replaceAll(/[A-Z]/g, (l) => ` ${l.toLowerCase()}`);
	return words.charAt(0).toUpperCase() + words.slice(1);
};

// The field that stands for the row, as its link and its page's title: the first text, else the first.
const fieldTitle = (fields: readonly ModelField[]): ModelField | undefined =>
	fields.find((field) => field.kind === "text") ?? fields[0];

const fieldShown = ({ kind, name }: ModelField): string =>
	kind === "boolean" ? `{foo.${name} ? "Yes" : "No"}` : `{foo.${name}}`;

// What the form posted, kept so a refused form shows it again. A checkbox posts nothing when off.
const valueRead = ({ kind, name }: ModelField): string =>
	kind === "boolean"
		? `${name}: formData.has("${name}"),`
		: `${name}: String(formData.get("${name}") ?? ""),`;

// An empty number stays missing: Number("") is 0.
const valueParsed = ({ kind, name }: ModelField): string =>
	kind === "number"
		? `${name}: values.${name} === "" ? undefined : Number(values.${name}),`
		: `${name}: values.${name},`;

const inputTypes = {
	date: ' type="date"',
	number: ' step="any" type="number"',
	text: "",
} as const;

// `saved` is the row's own value, on the page that changes it.
const fieldInput = (
	{ kind, name }: ModelField,
	{ saved }: { saved: boolean },
): string => {
	const label = `<Label htmlFor="${name}">${fieldLabel(name)}</Label>`;
	if (kind === "boolean") {
		const value = `values?.${name} ?? ${saved ? `foo.${name}` : "false"}`;
		return `<div className="flex items-center gap-2">
	<input defaultChecked={${value}} id="${name}"${saved ? ` key={String(${value})}` : ""} name="${name}" type="checkbox" />
	${label}
</div>`;
	}
	const fallback = kind === "number" ? `String(foo.${name})` : `foo.${name}`;
	const value = `values?.${name} ?? ${saved ? fallback : '""'}`;
	return `<div className="space-y-2">
	${label}
	<Input
		aria-describedby={errors?.${name} ? "${name}-error" : undefined}
		aria-invalid={errors?.${name} ? true : undefined}
		defaultValue={${value}}
		id="${name}"
		${saved ? `key={${value}}` : ""}
		name="${name}"
		required${inputTypes[kind]}
	/>
	{errors?.${name} ? (
		<FieldError id="${name}-error">{errors.${name}.join(" ")}</FieldError>
	) : null}
</div>`;
};

// Foo's Name field in the page's form, from its wrapper to the button below it.
const nameInput = ({
	indent,
	joined,
	value,
	key,
}: {
	indent: string;
	joined: string;
	key: string;
	value: string;
}): string =>
	`<div className="space-y-2">
	<Label htmlFor="name">Name</Label>
	<Input
		aria-describedby={nameErrors ? "name-error" : undefined}
		aria-invalid={nameErrors ? true : undefined}
		defaultValue={${value}}
		id="name"
${key}		name="name"
		required
	/>
	{nameErrors ? (
${joined}
	) : null}
</div>
`
		.split("\n")
		.map((line) => (line === "" ? line : `${indent}${line}`))
		.join("\n");

const formEdits = ({
	fields,
	indent,
	parse,
}: {
	fields: readonly ModelField[];
	indent: string;
	// The call that checks what was posted, and what it takes beside the fields.
	parse: { call: string; extra: string };
}): ModelEdit[] => [
	{
		from: `${indent}const name = String(formData.get("name") ?? "");\n${indent}const values = { name };\n${indent}const parsed = ${parse.call}({ ${parse.extra}name });\n`,
		to: `${indent}const values = { ${fields.map(valueRead).join(" ")} };\n${indent}const parsed = ${parse.call}({ ${parse.extra}${fields.map(valueParsed).join(" ")} });\n`,
	},
];

const titleEdits = (title: ModelField | undefined): ModelEdit[] => {
	const shown =
		title === undefined || title.kind === "boolean" ? undefined : title;
	const text =
		shown?.kind === "number"
			? `loaderData ? String(loaderData.foo.${shown.name}) : "Foo"`
			: `loaderData?.foo.${shown?.name} ?? "Foo"`;
	return [
		shown === undefined
			? {
					from: 'meta: Route.MetaFunction = ({ loaderData }) => [\n\t{ title: loaderData?.foo.name ?? "Foo" },\n];',
					to: 'meta: Route.MetaFunction = () => [{ title: "Foo" }];',
				}
			: { from: 'loaderData?.foo.name ?? "Foo"', to: text },
		{
			from: "<CardTitle>{foo.name}</CardTitle>",
			to: `<CardTitle>${shown === undefined ? "Foo" : fieldShown(shown)}</CardTitle>`,
		},
		{
			from: "This permanently deletes {foo.name}.",
			to: "This cannot be undone.",
		},
	];
};

export const modelFieldsPagesEdits = (
	fields: readonly ModelField[],
): Record<string, readonly ModelEdit[]> => {
	const title = fieldTitle(fields);
	const link = (shown: string) => `										${shown}
									</Link>
								</TableCell>
`;
	const cell = (field: ModelField): string =>
		field === title
			? `<TableCell>
									<Link
										className="underline"
										to={href("/foos/:fooId", { fooId: foo.id })}
									>
${link(fieldShown(field))}`
			: `<TableCell>${fieldShown(field)}</TableCell>\n`;
	return {
		"src/ui/routes/foo-detail.tsx": [
			...titleEdits(title),
			...formEdits({
				fields,
				indent: "\t\t",
				parse: { call: "FooUpdateInput.safeParse", extra: "fooId, " },
			}),
			{
				from: `		if (result.error.type === "FooNameTaken") {
			return data(
				{ errors: { name: [result.error.message] }, values },
				{ status: fooErrorStatus.FooNameTaken },
			);
		}
`,
				to: "",
			},
			{ from: "\tconst nameErrors = errors?.name;\n", to: "" },
			// A checkbox is never refused, so a page of only those shows no errors.
			...(fields.some((field) => field.kind !== "boolean")
				? []
				: [
						{
							from: `	const errors =
		actionData && "errors" in actionData ? actionData.errors : undefined;
`,
							to: "",
						},
					]),
			{
				from: nameInput({
					indent: "\t\t\t\t\t\t\t",
					joined:
						'\t\t<FieldError id="name-error">\n\t\t\t{nameErrors.join(" ")}\n\t\t</FieldError>',
					key: "\t\tkey={values?.name ?? foo.name}\n",
					value: "values?.name ?? foo.name",
				}),
				to: `${fields.map((f) => fieldInput(f, { saved: true })).join("\n")}\n`,
			},
		],
		"src/ui/routes/foo-list.tsx": [
			...formEdits({
				fields,
				indent: "\t",
				parse: { call: "FooCreateInput.safeParse", extra: "" },
			}),
			{
				from: `		if (result.error.type === "FooNameTaken") {
			return data(
				{ errors: { name: [result.error.message] }, values },
				{ status: fooErrorStatus.FooNameTaken },
			);
		}
`,
				to: "",
			},
			{
				from: "\tconst nameErrors = actionData?.errors.name;\n",
				to: `${fields.some((f) => f.kind !== "boolean") ? "\tconst errors = actionData?.errors;\n" : ""}\tconst values = actionData?.values;\n`,
			},
			{
				from: nameInput({
					indent: "\t\t\t\t\t\t",
					joined:
						'\t\t<FieldError id="name-error">{nameErrors.join(" ")}</FieldError>',
					key: "",
					value: 'actionData?.values.name ?? ""',
				}),
				to: `${fields.map((f) => fieldInput(f, { saved: false })).join("\n")}\n`,
			},
			{
				from: "<TableHead>Name</TableHead>",
				to: fields
					.map((f) => `<TableHead>${fieldLabel(f.name)}</TableHead>`)
					.join("\n"),
			},
			{ from: "colSpan={2}", to: `colSpan={${fields.length + 1}}` },
			{
				from: `<TableCell>
									<Link
										className="underline"
										to={href("/foos/:fooId", { fooId: foo.id })}
									>
${link("{foo.name}")}`,
				to: fields.map(cell).join(""),
			},
		],
	};
};
