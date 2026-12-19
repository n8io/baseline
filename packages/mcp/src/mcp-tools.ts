import {
	type McpJsonObject,
	mcpSchemaIsObject,
	mcpSchemaResolve,
} from "./mcp-schema-resolve.ts";
import type { McpTool, McpToolInputSchema } from "./mcp-tool.ts";
import type { McpToolPolicy } from "./mcp-tool-policy.ts";

/** What `mcpToolsCreate` reads: the API's OpenAPI document and which writes to expose. */
export type McpToolsOptions = {
	/** The parsed `/api/v1/openapi.json`. */
	readonly document: McpJsonObject;
	/** Defaults to no writes. */
	readonly policy?: McpToolPolicy | null;
};

type OperationShape = {
	readonly description?: unknown;
	readonly operationId?: unknown;
	readonly parameters?: unknown;
	readonly requestBody?: unknown;
	readonly summary?: unknown;
};

type ParameterShape = {
	readonly description?: unknown;
	readonly in?: unknown;
	readonly name?: unknown;
	readonly required?: unknown;
	readonly schema?: unknown;
};

type BodySchemaShape = {
	readonly properties?: unknown;
	readonly required?: unknown;
};

type DocumentShape = { readonly paths?: unknown };

type RequestBodyShape = {
	readonly content?: unknown;
	readonly required?: unknown;
};

const readMethods: readonly string[] = ["get", "head", "query"];
const writeMethods: readonly string[] = ["delete", "patch", "post", "put"];

const operationsOf = (
	document: McpJsonObject,
): readonly {
	readonly method: string;
	readonly operation: OperationShape;
	readonly path: string;
}[] => {
	const paths = (document as DocumentShape).paths;
	if (!mcpSchemaIsObject(paths)) {
		throw new TypeError(
			"mcpToolsCreate: document.paths must be an object, found " +
				JSON.stringify(paths),
		);
	}
	return Object.entries(paths).flatMap(([path, item]) =>
		mcpSchemaIsObject(item)
			? Object.entries(item).flatMap(([method, operation]) =>
					[...readMethods, ...writeMethods].includes(method) &&
					mcpSchemaIsObject(operation)
						? [{ method, operation: operation as OperationShape, path }]
						: [],
				)
			: [],
	);
};

const inputSchemaOf = ({
	document,
	name,
	operation,
	pathItem,
}: {
	readonly document: McpJsonObject;
	readonly name: string;
	readonly operation: OperationShape;
	readonly pathItem: unknown;
}): McpToolInputSchema => {
	const parameters = [
		...(Array.isArray((pathItem as OperationShape | undefined)?.parameters)
			? ((pathItem as OperationShape).parameters as readonly unknown[])
			: []),
		...(Array.isArray(operation.parameters)
			? (operation.parameters as readonly unknown[])
			: []),
	]
		.map((parameter) => mcpSchemaResolve(document, parameter))
		.filter(mcpSchemaIsObject) as readonly ParameterShape[];
	const requestBody = mcpSchemaIsObject(operation.requestBody)
		? (mcpSchemaResolve(document, operation.requestBody) as RequestBodyShape)
		: undefined;
	const content = requestBody?.content;
	const body = mcpSchemaIsObject(content)
		? (
				Object.values(content).find(mcpSchemaIsObject) as
					| { readonly schema?: unknown }
					| undefined
			)?.schema
		: undefined;
	const bodyResolved = mcpSchemaResolve(document, body) as
		| BodySchemaShape
		| undefined;
	const bodyProperties =
		mcpSchemaIsObject(bodyResolved) &&
		mcpSchemaIsObject(bodyResolved.properties)
			? bodyResolved.properties
			: null;
	const bodyRequired =
		mcpSchemaIsObject(bodyResolved) && Array.isArray(bodyResolved.required)
			? (bodyResolved.required as readonly string[])
			: [];
	const parameterProperties = Object.fromEntries(
		parameters.map((parameter) => [
			String(parameter.name),
			{
				...(mcpSchemaIsObject(parameter.schema) ? parameter.schema : {}),
				...(typeof parameter.description === "string"
					? { description: parameter.description }
					: {}),
			},
		]),
	);
	const clash = Object.keys(parameterProperties).find(
		(key) => bodyProperties !== null && key in bodyProperties,
	);
	if (clash !== undefined) {
		throw new TypeError(
			`mcpToolsCreate: ${name} has "${clash}" as both a parameter and a body field`,
		);
	}
	const bodyEntries =
		bodyProperties !== null
			? bodyProperties
			: body === undefined
				? {}
				: { body: bodyResolved };
	const required = [
		...parameters
			.filter(
				(parameter) => parameter.required === true || parameter.in === "path",
			)
			.map((parameter) => String(parameter.name)),
		...(bodyProperties !== null
			? bodyRequired
			: body !== undefined && requestBody?.required === true
				? ["body"]
				: []),
	];
	return {
		additionalProperties: false,
		properties: { ...parameterProperties, ...bodyEntries },
		...(required.length > 0 ? { required } : {}),
		type: "object",
	};
};

/**
 * Builds the tools for an API from its OpenAPI document, sorted by name. Every read
 * (`get`, `head`, `query`) becomes a tool; `delete`, `patch`, `post` and `put` become tools
 * only when their `operationId` is in `policy.writes`. A tool's `name` is the `operationId`,
 * its `description` the operation's `summary` (then `description`), and its `inputSchema` one
 * object holding the path and query parameters and the body's fields, with every `$ref`
 * inlined. A body that is not an object goes under `body`.
 *
 * Throws `TypeError` when `document.paths` is missing, an operation has no `operationId`, two
 * operations share one, a `writes` entry names no write operation (a typo must not silently
 * hide a tool), a `$ref` cannot be followed, or a parameter and a body field share a name.
 */
export const mcpToolsCreate = ({
	document,
	policy,
}: McpToolsOptions): readonly McpTool[] => {
	const writes = policy?.writes ?? [];
	const operations = operationsOf(document);
	const names = operations.map(({ operation, path }) => {
		if (typeof operation.operationId !== "string") {
			throw new TypeError(
				`mcpToolsCreate: ${path} has an operation with no operationId`,
			);
		}
		return operation.operationId;
	});
	const duplicate = names.find((name, index) => names.indexOf(name) !== index);
	if (duplicate !== undefined) {
		throw new TypeError(
			`mcpToolsCreate: operationId "${duplicate}" is used twice`,
		);
	}
	const writeNames = operations
		.filter(({ method }) => writeMethods.includes(method))
		.map(({ operation }) => operation.operationId);
	const unknown = writes.find((name) => !writeNames.includes(name));
	if (unknown !== undefined) {
		throw new TypeError(
			`mcpToolsCreate: writes lists "${unknown}", which is not a write operation, found ${JSON.stringify(writeNames)}`,
		);
	}
	const paths = (document as DocumentShape).paths as McpJsonObject;
	return operations
		.flatMap(({ method, operation, path }): readonly McpTool[] => {
			const name = operation.operationId as string;
			const access = readMethods.includes(method) ? "read" : "write";
			if (access === "write" && !writes.includes(name)) {
				return [];
			}
			const description = [operation.summary, operation.description].find(
				(text): text is string => typeof text === "string" && text !== "",
			);
			return [
				{
					access,
					description: description ?? name,
					inputSchema: inputSchemaOf({
						document,
						name,
						operation,
						pathItem: paths[path],
					}),
					name,
					operation: { method: method.toUpperCase(), path },
				},
			];
		})
		.toSorted((a, b) => a.name.localeCompare(b.name));
};
