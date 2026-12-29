import {
	sharedOpenapiInputRead,
	sharedOpenapiOperationsRead,
} from "@n8io/baseline-shared";
import { mcpBudget } from "./mcp-budget.ts";
import { mcpSchemaCompact } from "./mcp-schema-compact.ts";
import {
	type McpJsonObject,
	mcpSchemaIsObject,
} from "./mcp-schema-is-object.ts";
import { mcpSchemaResolve } from "./mcp-schema-resolve.ts";
import { mcpTextShorten } from "./mcp-text-shorten.ts";
import type {
	McpTool,
	McpToolAnnotations,
	McpToolInputSchema,
} from "./mcp-tool.ts";
import type { McpToolPolicy } from "./mcp-tool-policy.ts";

/** What `mcpToolsCreate` reads: the API's OpenAPI document and which writes to expose. */
export type McpToolsOptions = {
	/** The parsed `/api/v1/openapi.json`. */
	readonly document: McpJsonObject;
	/** Defaults to no writes. */
	readonly policy?: McpToolPolicy | null;
};

type Operation = {
	readonly id: string;
	readonly method: string;
	readonly node: McpJsonObject;
	readonly path: string;
	readonly pathItem: McpJsonObject;
};

type Input = {
	readonly body: {
		/** The body's named fields; `null` when it is not an object of them. */
		readonly fields: McpJsonObject | null;
		readonly media: string | null;
		readonly required: boolean;
		readonly schema: unknown;
	};
	readonly parameters: readonly McpJsonObject[];
};

const readMethods: readonly string[] = ["get", "head", "options", "query"];
const writeMethods: readonly string[] = ["delete", "patch", "post", "put"];
// The methods that send a JSON body; the others send their arguments in the query.
const bodyMethods: readonly string[] = ["patch", "post", "put", "query"];

const objectOf = (value: unknown): McpJsonObject =>
	mcpSchemaIsObject(value) ? value : {};

const listOf = (value: unknown): readonly unknown[] =>
	Array.isArray(value) ? value : [];

const stringsOf = (value: unknown): readonly string[] =>
	listOf(value).filter((item): item is string => typeof item === "string");

const operationsOf = (document: McpJsonObject): readonly Operation[] => {
	const paths = document["paths"];
	if (!mcpSchemaIsObject(paths)) {
		throw new TypeError(
			`mcpToolsCreate: document.paths must be an object, found ${JSON.stringify(paths)}`,
		);
	}
	return sharedOpenapiOperationsRead({ caller: "mcpToolsCreate", document })
		.filter(({ method }) => [...readMethods, ...writeMethods].includes(method))
		.map(({ method, operation, path, pathItem }) => {
			const id = operation["operationId"];
			if (typeof id !== "string") {
				throw new TypeError(
					`mcpToolsCreate: ${path} has an operation with no operationId`,
				);
			}
			return { id, method, node: operation, path, pathItem };
		});
};

// The operation's parameters and body, with every `$ref` of the parts a tool uses inlined.
const inputOf = (document: McpJsonObject, operation: Operation): Input => {
	const { body, parameters } = sharedOpenapiInputRead({
		caller: "mcpToolsCreate",
		document,
		method: operation.method,
		operation: operation.node,
		pathItem: operation.pathItem,
	});
	// A body the tool cannot send as JSON, or a method that sends none, gives the tool no body input.
	const sendsBody = body.json && bodyMethods.includes(operation.method);
	const schema = sendsBody
		? mcpSchemaResolve(document, body.schema)
		: undefined;
	const properties = objectOf(schema)["properties"];
	return {
		body: {
			fields: mcpSchemaIsObject(properties) ? properties : null,
			media: sendsBody ? body.media : null,
			required: sendsBody && body.required,
			schema,
		},
		parameters: parameters
			.map((parameter) => mcpSchemaResolve(document, parameter))
			.filter(mcpSchemaIsObject)
			.filter(
				(parameter) =>
					parameter["in"] === "path" || parameter["in"] === "query",
			),
	};
};

const parameterSchemaOf = (parameter: McpJsonObject): McpJsonObject => ({
	...objectOf(parameter["schema"]),
	...(typeof parameter["description"] === "string"
		? { description: parameter["description"] }
		: {}),
});

const inputSchemaOf = (
	operation: Operation,
	{ body, parameters }: Input,
): McpToolInputSchema => {
	const parameterProperties = Object.fromEntries(
		parameters.map((parameter) => [
			String(parameter["name"]),
			parameterSchemaOf(parameter),
		]),
	);
	const { fields } = body;
	const bodyProperties =
		fields ?? (body.schema === undefined ? {} : { body: body.schema });
	const sources = new Map<string, "body" | "path" | "query">();
	for (const [name, source] of [
		...parameters.map((parameter): [string, "path" | "query"] => [
			String(parameter["name"]),
			parameter["in"] === "path" ? "path" : "query",
		]),
		...Object.keys(bodyProperties).map((name): [string, "body"] => [
			name,
			"body",
		]),
	]) {
		const first = sources.get(name);
		if (first === undefined) {
			sources.set(name, source);
			continue;
		}
		if (first === "body" || source === "body") {
			throw new TypeError(
				`mcpToolsCreate: ${operation.id} has "${name}" as both a parameter and a body field`,
			);
		}
		throw new TypeError(
			`mcpToolsCreate: ${operation.id} has "${name}" as both a path and a query parameter`,
		);
	}
	const bodyRequired =
		fields === null
			? body.required && body.schema !== undefined
				? ["body"]
				: []
			: stringsOf(objectOf(body.schema)["required"]);
	const required = [
		...new Set([
			...parameters
				.filter(
					(parameter) =>
						parameter["required"] === true || parameter["in"] === "path",
				)
				.map((parameter) => String(parameter["name"])),
			...bodyRequired,
		]),
	];
	return {
		additionalProperties: false,
		properties: Object.fromEntries(
			Object.entries({ ...parameterProperties, ...bodyProperties }).map(
				([name, schema]) => [name, mcpSchemaCompact(schema)],
			),
		),
		...(required.length > 0 ? { required } : {}),
		type: "object",
	};
};

const descriptionOf = (operation: Operation): string =>
	mcpTextShorten({
		max: mcpBudget.descriptionChars,
		text:
			[operation.node["summary"], operation.node["description"]]
				.filter(
					(text): text is string => typeof text === "string" && text !== "",
				)
				.at(0) ?? operation.id,
	});

const toolNamePattern = /^[A-Za-z0-9_.-]{1,128}$/;

const annotationsOf = (operation: Operation): McpToolAnnotations => {
	const readOnly = readMethods.includes(operation.method);
	return {
		...(readOnly
			? {}
			: {
					destructiveHint: operation.method === "delete",
					idempotentHint: ["delete", "put"].includes(operation.method),
				}),
		openWorldHint: false,
		readOnlyHint: readOnly,
	};
};

const checkOperations = (
	operations: readonly Operation[],
	writes: readonly string[],
): void => {
	const ids = operations.map(({ id }) => id);
	const badName = ids.find((id) => !toolNamePattern.test(id));
	if (badName !== undefined) {
		throw new TypeError(
			`mcpToolsCreate: operationId must be 1 to 128 characters of A-Z a-z 0-9 _ - . , found "${badName}"`,
		);
	}
	const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
	if (duplicate !== undefined) {
		throw new TypeError(
			`mcpToolsCreate: operationId "${duplicate}" is used twice`,
		);
	}
	const writeIds = operations
		.filter(({ method }) => writeMethods.includes(method))
		.map(({ id }) => id);
	const unknown = writes.find((id) => !writeIds.includes(id));
	if (unknown !== undefined) {
		throw new TypeError(
			`mcpToolsCreate: writes lists "${unknown}", which is not a write operation, found ${JSON.stringify(writeIds)}`,
		);
	}
};

/**
 * Builds the tools for an API from its OpenAPI document, sorted by name. Every read
 * (`get`, `head`, `options`, `query`) becomes a tool; `delete`, `patch`, `post` and `put` become tools
 * only when their `operationId` is in `policy.writes`. A tool's `name` is the `operationId`,
 * its `description` the operation's `summary` (then `description`), and its `inputSchema` one
 * object holding the path and query parameters and, for a method that sends one, the body's
 * fields, with every `$ref` inlined. Header and cookie parameters are not tool inputs, even required ones such as
 * `If-Match`. A body that is not an object goes under `body`. Each tool also carries MCP
 * `annotations` (`McpToolAnnotations`).
 *
 * Throws `TypeError` when `document.paths` is missing, an operation has no `operationId` or one that is not 1 to 128 characters of `A-Z a-z 0-9 _ - .` (the MCP spec's tool-name rule), two
 * operations share one, a `writes` entry names no write operation (a typo must not silently
 * hide a tool), a `$ref` cannot be followed, a path and a query parameter share a name, or a
 * parameter and a body field share a name. A body that is not JSON is offered no input.
 */
export const mcpToolsCreate = ({
	document,
	policy,
}: McpToolsOptions): readonly McpTool[] => {
	const writes = policy?.writes ?? [];
	const operations = operationsOf(document);
	checkOperations(operations, writes);
	return operations
		.filter(
			(operation) =>
				readMethods.includes(operation.method) || writes.includes(operation.id),
		)
		.map((operation): McpTool => {
			const input = inputOf(document, operation);
			return {
				access: readMethods.includes(operation.method) ? "read" : "write",
				annotations: annotationsOf(operation),
				description: descriptionOf(operation),
				inputSchema: inputSchemaOf(operation, input),
				name: operation.id,
				operation: {
					bodyMedia: input.body.media,
					bodyWhole:
						input.body.fields === null && input.body.schema !== undefined,
					method: operation.method.toUpperCase(),
					path: operation.path,
					query: input.parameters
						.filter((parameter) => parameter["in"] === "query")
						.map((parameter) => String(parameter["name"])),
				},
			};
		})
		.toSorted((a, b) => a.name.localeCompare(b.name));
};
