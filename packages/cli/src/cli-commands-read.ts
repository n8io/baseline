// Reads an OpenAPI document into the commands the CLI offers: one per operation, grouped by its tag.

import {
	sharedOpenapiBodyIsSent,
	sharedOpenapiInputRead,
	sharedOpenapiOperationsRead,
	sharedOpenapiRefFollow,
} from "@n8io/baseline-shared";
import { cliAttributeOf } from "./cli-attribute-of.ts";
import { cliKebab } from "./cli-kebab.ts";

/** The parts of an OpenAPI document the CLI reads. */
export type CliDocument = {
	readonly info?: {
		readonly description?: string;
		readonly title?: string;
		readonly [key: string]: unknown;
	};
	readonly paths?: Readonly<Record<string, unknown>>;
	/** The API's environments: `description` is the environment's name, `url` its base URL. */
	readonly servers?: readonly {
		readonly description?: string;
		readonly url: string;
		readonly [key: string]: unknown;
	}[];
	readonly tags?: readonly {
		readonly description?: string;
		readonly name: string;
		readonly [key: string]: unknown;
	}[];
	readonly [key: string]: unknown;
};

/** How a flag's text becomes a value. */
type CliFieldKind = "array" | "boolean" | "json" | "number" | "string";

/** One flag of a command: a path, query, header or body field. */
export type CliField = {
	/** The values the schema allows (its `enum`), as text; for an array, its items' values. */
	choices?: readonly string[];
	/** The schema's `default`, shown in the help; the CLI does not send it. */
	default?: unknown;
	/** The parameter's or schema's `description`. */
	description?: string;
	flag: string;
	in: "body" | "header" | "path" | "query";
	/** An array's item kind. */
	itemKind?: CliFieldKind;
	kind: CliFieldKind;
	name: string;
	required: boolean;
};

/** One command, read from one operation. */
export type CliCommand = {
	/** Whether the CLI sends a body (and offers --data and body flags). */
	body: boolean;
	/** Whether the generated SDK function has a body argument, sent or not: any operation with a requestBody. */
	bodySlot: boolean;
	description: string;
	fields: readonly CliField[];
	group: string;
	name: string;
	operationId: string;
	query: boolean;
	summary: string;
};

type Node = Readonly<Record<string, unknown>>;

// Flags the CLI keeps for itself, on every command.
const reservedFlags = new Set(["data", "env", "help", "token", "url"]);

// Top-level commands the CLI keeps for itself.
const reservedCommands = new Set(["help", "login"]);

const nodeIs = (value: unknown): value is Node =>
	typeof value === "object" && value !== null && !Array.isArray(value);

// The node a `$ref` chain ends at, or an empty one for a value that is not an object.
const refResolve = (document: CliDocument, value: unknown): Node => {
	const { node } = sharedOpenapiRefFollow({
		caller: "cliCreate: document",
		document,
		node: value,
	});
	return nodeIs(node) ? node : {};
};

// The one non-null type a schema allows, looking through `anyOf` and `oneOf` (Zod's nullable).
const typeOf = (document: CliDocument, schema: Node): unknown => {
	const types = new Set(
		[
			schema["type"],
			...[schema["anyOf"], schema["oneOf"]]
				.flatMap((members) => (Array.isArray(members) ? members : []))
				.map((member) => refResolve(document, member)["type"]),
		]
			.flat()
			.filter((type) => typeof type === "string" && type !== "null"),
	);
	if (types.size === 0 && Array.isArray(schema["enum"])) {
		return schema["enum"].every((value) => typeof value === "string")
			? "string"
			: undefined;
	}
	return types.size === 1 ? [...types][0] : undefined;
};

const kindOf = (document: CliDocument, node: Node): CliFieldKind => {
	const type = typeOf(document, node);
	if (type === "array") return "array";
	if (type === "integer" || type === "number") return "number";
	if (type === "string" || type === "boolean") return type;
	return "json";
};

// A schema and the members of its `anyOf` and `oneOf` (Zod's nullable), resolved.
const membersOf = (document: CliDocument, node: Node): Node[] => [
	node,
	...[node["anyOf"], node["oneOf"]]
		.flatMap((members) => (Array.isArray(members) ? members : []))
		.map((member) => refResolve(document, member)),
];

// The `enum` of a schema, as the text a flag takes, without the null a nullable adds.
const choicesOf = (document: CliDocument, node: Node): string[] | undefined => {
	const values = membersOf(document, node)
		.flatMap((member) => (Array.isArray(member["enum"]) ? member["enum"] : []))
		.filter((value) => value !== null)
		.map((value) =>
			typeof value === "string" ? value : JSON.stringify(value),
		);
	return values.length === 0 ? undefined : [...new Set(values)];
};

// The first non-empty text of `key` on the schema as written, then on what its `$ref` names.
const siblingRead = (nodes: Node[], key: "default" | "description") =>
	nodes
		.map((node) => node[key])
		.find((value) =>
			key === "default"
				? value !== undefined
				: typeof value === "string" && value !== "",
		);

// How a field's flag reads and describes its value: kind, allowed values, default and description.
const schemaRead = (
	document: CliDocument,
	schema: unknown,
): Pick<
	CliField,
	"choices" | "default" | "description" | "itemKind" | "kind"
> => {
	const node = refResolve(document, schema);
	const kind = kindOf(document, node);
	// OpenAPI 3.1 lets `default` and `description` sit beside a `$ref`; those win.
	const written = nodeIs(schema) ? [schema, node] : [node];
	const fallback = siblingRead(written, "default");
	const description = siblingRead(written, "description");
	// A nullable array keeps its `items` in the non-null member.
	const items = refResolve(
		document,
		membersOf(document, node).find((member) => member["items"] !== undefined)?.[
			"items"
		],
	);
	// A boolean is a switch, so its values are not listed.
	const choices =
		kind === "boolean"
			? undefined
			: choicesOf(document, kind === "array" ? items : node);
	return {
		...(choices === undefined ? {} : { choices }),
		...(fallback === undefined ? {} : { default: fallback }),
		...(typeof description === "string" ? { description } : {}),
		...(kind === "array" ? { itemKind: kindOf(document, items) } : {}),
		kind,
	};
};

// Path fields come first, in the order the path names them: the SDK's argument order.
const fieldsRead = ({
	document,
	method,
	operation,
	path,
	pathItem,
}: {
	document: CliDocument;
	method: string;
	operation: Node;
	path: string;
	pathItem: Node;
}): CliField[] => {
	const { body, parameters } = sharedOpenapiInputRead({
		caller: "cliCreate: document",
		document,
		method,
		operation,
		pathItem,
	});
	const other = parameters.find(
		(parameter) =>
			parameter["in"] !== "path" &&
			parameter["in"] !== "query" &&
			parameter["in"] !== "header",
	);
	if (other !== undefined) {
		throw new TypeError(
			`cliCreate: document ${String(operation["operationId"])} has a ${String(other["in"])} parameter, ${String(other["name"])}; the CLI sends only path, query, header and body fields`,
		);
	}
	const parameterFields = parameters
		.map(
			(parameter): CliField => ({
				flag: cliKebab(String(parameter["name"])),
				in:
					parameter["in"] === "path" || parameter["in"] === "header"
						? parameter["in"]
						: "query",
				// A path parameter without a schema is still text.
				...(parameter["schema"] === undefined && parameter["in"] === "path"
					? { kind: "string" }
					: schemaRead(document, parameter["schema"])),
				// The parameter's own description wins over its schema's.
				...(typeof parameter["description"] === "string" &&
				parameter["description"] !== ""
					? { description: parameter["description"] }
					: {}),
				name: String(parameter["name"]),
				required: parameter["required"] === true,
			}),
		)
		.sort((a, b) => fieldPlace(path, a) - fieldPlace(path, b));
	// The CLI sends only JSON, so a body of another type gives no flags.
	const schema = refResolve(document, body.json ? body.schema : undefined);
	const required = Array.isArray(schema["required"]) ? schema["required"] : [];
	const bodyFields = Object.entries(
		nodeIs(schema["properties"]) ? schema["properties"] : {},
	).map(
		([name, property]): CliField => ({
			flag: cliKebab(name),
			in: "body",
			...schemaRead(document, property),
			name,
			required: required.includes(name),
		}),
	);
	return [...parameterFields, ...bodyFields];
};

const fieldPlace = (path: string, field: CliField): number =>
	field.in === "path" ? path.indexOf(`{${field.name}}`) : path.length;

const textRead = (value: unknown): string =>
	typeof value === "string" ? value : "";

// Refuses a field flag the CLI cannot register, or two fields that clash.
const fieldFlagsCheck = ({
	fields,
	operationId,
}: {
	fields: readonly CliField[];
	operationId: string;
}): void => {
	const flags = fields.map((field) => field.flag);
	const clash = flags.find(
		(flag, index) => reservedFlags.has(flag) || flags.indexOf(flag) !== index,
	);
	if (clash !== undefined) {
		throw new TypeError(
			`cliCreate: document ${operationId} has two fields that are both --${clash}, or one that the CLI keeps for itself (--data, --env, --help, --token, --url); rename one`,
		);
	}
	// Commander splits a flag on spaces, commas and pipes, and cannot read a dash that leads, doubles or ends the name.
	const unreadable = flags.find((flag) => /[\s,|]|^-|--|-$/.test(flag));
	if (unreadable !== undefined) {
		throw new TypeError(
			`cliCreate: document ${operationId} has a field whose flag --${unreadable} is not one the CLI can read as a single flag (no spaces, commas or pipes, no leading, doubled or trailing dash); rename it`,
		);
	}
	const attributes = fields.map(cliAttributeOf);
	const shared = attributes.findIndex(
		(attribute, index) => attributes.indexOf(attribute) !== index,
	);
	if (shared !== -1) {
		const first = attributes.indexOf(attributes[shared] ?? "");
		throw new TypeError(
			`cliCreate: document ${operationId} has --${flags[first]} and --${flags[shared]}, which both store under ${attributes[shared]}; rename one`,
		);
	}
	const negation = flags.find((flag) => flag.startsWith("no-"));
	if (negation !== undefined) {
		throw new TypeError(
			`cliCreate: document ${operationId} has a field that is --${negation}, but the CLI keeps --no- flags to turn a boolean off; rename it`,
		);
	}
};

/**
 * One command per operation: `<tag> <rest of operationId>` in kebab-case, so `fooCreate` under the
 * tag `foo` is `foo create`. Throws on an operation the CLI cannot name or give flags to.
 */
export const cliCommandsRead = (document: CliDocument): readonly CliCommand[] =>
	sharedOpenapiOperationsRead({ caller: "cliCreate: document", document }).map(
		({ method, operation, path, pathItem }): CliCommand => {
			const operationId = textRead(operation["operationId"]);
			const tags = Array.isArray(operation["tags"]) ? operation["tags"] : [];
			const tag = textRead(tags[0]);
			const where = `${method.toUpperCase()} ${path}`;
			if (
				tags.length !== 1 ||
				tag === "" ||
				!operationId.startsWith(tag) ||
				!/^[A-Z]/.test(operationId.slice(tag.length))
			) {
				throw new TypeError(
					`cliCreate: document ${where} needs one tag and an operationId that starts with it (tag foo, operationId fooCreate), not tags ${JSON.stringify(tags)} and operationId "${operationId}"`,
				);
			}
			const group = cliKebab(tag);
			const name = cliKebab(operationId.slice(tag.length));
			if (reservedCommands.has(group) || name === "help") {
				throw new TypeError(
					`cliCreate: document ${operationId} would be the command "${group} ${name}", but the CLI keeps login and help for itself; rename its tag or operationId`,
				);
			}
			const fields = fieldsRead({
				document,
				method,
				operation,
				path,
				pathItem,
			});
			fieldFlagsCheck({ fields, operationId });
			const summary = textRead(operation["summary"]);
			const bodySlot = operation["requestBody"] !== undefined;
			return {
				body: bodySlot && sharedOpenapiBodyIsSent(method),
				bodySlot,
				description: textRead(operation["description"]) || summary,
				fields,
				group,
				name,
				operationId,
				query: fields.some((field) => field.in === "query"),
				summary,
			};
		},
	);
