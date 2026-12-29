import { z } from "zod";

type Kind = "boolean" | "number" | "string";
type Field = { kind: Kind; list: boolean };
type Node = { [key: string]: unknown };

/** A query string as Hono reads it: a key sent once is text, a key sent again is a list of text. */
export type HttpQueryGetText = Readonly<
	Record<string, string | readonly string[]>
>;

/** Whether `value` is a query as Hono reads it: an object whose values are text or lists of text. */
export const httpQueryGetInputIsText = (
	value: unknown,
): value is HttpQueryGetText =>
	typeof value === "object" &&
	value !== null &&
	!Array.isArray(value) &&
	Object.values(value).every(
		(item) =>
			typeof item === "string" ||
			(Array.isArray(item) && item.every((text) => typeof text === "string")),
	);

const nodeIs = (value: unknown): value is Node =>
	typeof value === "object" && value !== null && !Array.isArray(value);

// A JSON Schema's scalar type; `["integer", "null"]` and a nullable `anyOf` read as their one type.
const kindRead = (schema: unknown): Kind | undefined => {
	if (!nodeIs(schema)) return undefined;
	const types = [
		...(Array.isArray(schema["type"]) ? schema["type"] : [schema["type"]]),
		...(Array.isArray(schema["anyOf"])
			? // A member with no `type` (a date, a `oneOf`, a nested `anyOf`) makes the field unreadable.
				schema["anyOf"].map((member) =>
					nodeIs(member) ? (member["type"] ?? "") : "",
				)
			: []),
	].filter((type) => type !== undefined && type !== "null");
	const [type, ...others] = [...new Set(types)];
	if (others.length > 0) return undefined;
	if (type === "integer" || type === "number") return "number";
	if (type === "boolean" || type === "string") return type;
	return undefined;
};

// A nullable list is `anyOf` of the list and `null`, which a query string has no text for.
const nullUnwrap = (schema: unknown): unknown => {
	const members = nodeIs(schema) ? schema["anyOf"] : undefined;
	if (!Array.isArray(members)) return schema;
	const [member, ...others] = members.filter(
		(item) => !nodeIs(item) || item["type"] !== "null",
	);
	return others.length === 0 ? member : schema;
};

const fieldRead = (schema: unknown): Field | undefined => {
	const kind = kindRead(schema);
	if (kind !== undefined) return { kind, list: false };
	// Only a list has `items`; anything else reads as no field.
	const list = nullUnwrap(schema);
	const items = kindRead(nodeIs(list) ? list["items"] : undefined);
	return items === undefined ? undefined : { kind: items, list: true };
};

const fieldsRead = (
	schema: z.ZodType,
): readonly (readonly [string, Field | undefined])[] | undefined => {
	// An empty registry, since a schema's `.meta({ id })` would turn its field into a `$ref`.
	const json = z.toJSONSchema(schema, {
		io: "input",
		metadata: z.registry(),
		unrepresentable: "any",
	});
	const properties = nodeIs(json) ? json["properties"] : undefined;
	if (!nodeIs(properties)) return undefined;
	return Object.entries(properties).map(
		([name, property]) => [name, fieldRead(property)] as const,
	);
};

/** Whether `schema` is an object with named fields, not a union, a record or a list. */
export const httpQueryGetInputIsObject = (schema: z.ZodType): boolean =>
	fieldsRead(schema) !== undefined;

/** The first field of `schema`'s object a query string cannot carry, if there is one. */
export const httpQueryGetInputUnreadableName = (
	schema: z.ZodType,
): string | undefined =>
	fieldsRead(schema)?.find(([, field]) => field === undefined)?.[0];

const number = /^-?(0|[1-9]\d*)(\.\d+)?$/;

// Text that is not what its field takes stays text, so the schema refuses it by name.
const textRead = (kind: Kind, text: string): unknown => {
	if (kind === "number") return number.test(text) ? Number(text) : text;
	if (kind === "boolean" && text === "true") return true;
	if (kind === "boolean" && text === "false") return false;
	return text;
};

/**
 * Reads a query string into the input `schema` describes, so a GET can carry what a QUERY's JSON
 * body does: each value becomes its field's number or boolean (`"true"` or `"false"` only), and a
 * list field takes its key once or repeated (`?tag=a&tag=b`). A key the schema does not name passes
 * through as text, and so does text that is not its field's type: `schema` then refuses both.
 *
 * Returns `undefined` when `schema` is not an object of text, numbers, booleans and lists of
 * those: a query string has no standard way to carry anything nested.
 */
export const httpQueryGetInputCreate = (
	schema: z.ZodType,
):
	| ((query: HttpQueryGetText) => Readonly<Record<string, unknown>>)
	| undefined => {
	const entries = fieldsRead(schema);
	if (entries === undefined) return undefined;
	if (entries.some(([, field]) => field === undefined)) return undefined;
	const fields = new Map(entries);
	return (query) =>
		Object.fromEntries(
			Object.entries(query).map(([name, value]) => {
				const field = fields.get(name);
				if (field === undefined) return [name, value];
				const texts = typeof value === "string" ? [value] : value;
				const values = texts.map((text) => textRead(field.kind, text));
				// A scalar sent twice stays a list, which the schema refuses.
				return [name, field.list || values.length !== 1 ? values : values[0]];
			}),
		);
};
