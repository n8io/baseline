// What an MCP tool's operation says about where each argument goes: path, query or body. Part of
// the `mcp` Piece; `src/mcp-open.ts` is the one file that names it.
export type McpOpenJson = { readonly [key: string]: unknown };

/** Where the arguments of one operation go, read from the OpenAPI document. */
export type McpOpenOperationParts = {
	/** The body's media type, such as `application/json`; `null` when the operation takes no body. */
	readonly bodyMedia: string | null;
	/** True when the body is not an object of named fields, so the tool takes it whole as `body`. */
	readonly bodyWhole: boolean;
	/** The names of the operation's query parameters. */
	readonly query: ReadonlySet<string>;
};

const isObject = (value: unknown): value is McpOpenJson =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const objectOf = (value: unknown): McpOpenJson =>
	isObject(value) ? value : {};

const listOf = (value: unknown): readonly unknown[] =>
	Array.isArray(value) ? value : [];

// Follows a local `#/a/b` reference; anything else is returned as it is.
const refFollow = (document: McpOpenJson, value: unknown): unknown => {
	if (!isObject(value) || typeof value["$ref"] !== "string") return value;
	const pointer = value["$ref"];
	if (!pointer.startsWith("#/")) return undefined;
	return pointer
		.slice(2)
		.split("/")
		.map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
		.reduce<unknown>(
			(node, part) => (isObject(node) ? node[part] : undefined),
			document,
		);
};

/**
 * The parts of `method` on `path` in the OpenAPI `document`: its query parameter names and its body.
 * A `$ref` is followed one level; an unknown operation has no query and no body.
 */
export const mcpOpenOperationParts = ({
	document,
	method,
	path,
}: {
	document: McpOpenJson;
	method: string;
	path: string;
}): McpOpenOperationParts => {
	const item = objectOf(objectOf(document["paths"])[path]);
	const node = objectOf(item[method.toLowerCase()]);
	const query = new Set(
		[...listOf(item["parameters"]), ...listOf(node["parameters"])]
			.map((parameter) => refFollow(document, parameter))
			.filter(isObject)
			.filter((parameter) => parameter["in"] === "query")
			.map((parameter) => String(parameter["name"])),
	);
	const body = refFollow(document, node["requestBody"]);
	const content = objectOf(objectOf(body)["content"]);
	const [media] = Object.keys(content);
	const schema = refFollow(
		document,
		media === undefined ? undefined : objectOf(content[media])["schema"],
	);
	return {
		bodyMedia: media ?? null,
		// A `$ref` to a component is an object schema in this API; only a schema with a type that is
		// not `object` is taken whole.
		bodyWhole:
			isObject(schema) &&
			typeof schema["type"] === "string" &&
			schema["type"] !== "object",
		query,
	};
};
