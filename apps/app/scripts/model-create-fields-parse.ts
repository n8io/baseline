import { lineIsFoo } from "./template-render-scan.ts";

export const modelFieldKinds = ["text", "number", "date", "boolean"] as const;
export type ModelFieldKind = (typeof modelFieldKinds)[number];

// A field named on the command line, as in `dueOn:date`.
export type ModelField = { kind: ModelFieldKind; name: string };

// What every Model has already, and `intent`, which the detail page's form posts beside the fields.
const namesTaken = [
	"archivedAt",
	"constructor",
	"createdAt",
	"createdBy",
	"id",
	"intent",
	"updatedAt",
];

const kindIs = (kind: string | undefined): kind is ModelFieldKind =>
	modelFieldKinds.some((known) => known === kind);

const fieldParse = (text: string): ModelField | string => {
	const [name = "", kind, ...rest] = text.split(":");
	if (!kindIs(kind) || rest.length > 0) {
		return `"${text}" is not a field: write <name>:<type>, where the type is ${modelFieldKinds.join(", ")}`;
	}
	if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) {
		return `"${name}" is not a field name: write it in camelCase, as in dueOn:date`;
	}
	if (namesTaken.includes(name)) {
		return `"${name}" is taken: every Model has it already, or its pages do`;
	}
	if (lineIsFoo(name)) {
		return `"${name}" names foo, the Template's example name, which the render renames`;
	}
	return { kind, name };
};

// The fields the arguments name, or the reason the first wrong one is refused.
export const modelFieldsParse = (
	texts: readonly string[],
): { fields: ModelField[] } | { refusal: string } => {
	const parsed = texts.map(fieldParse);
	const refusal = parsed.find((field) => typeof field === "string");
	if (refusal !== undefined) return { refusal };
	const fields = parsed.filter((field) => typeof field !== "string");
	const twice = fields.find(
		({ name }, index) => fields.findIndex((f) => f.name === name) !== index,
	);
	return twice === undefined
		? { fields }
		: { refusal: `"${twice.name}" is named twice` };
};
