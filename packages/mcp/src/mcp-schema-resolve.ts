/** A JSON value read from the OpenAPI document, narrowed to a plain object. */
export type McpJsonObject = { readonly [key: string]: unknown };

/** True for a plain JSON object (not null, not an array). */
export const mcpSchemaIsObject = (value: unknown): value is McpJsonObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const refPrefix = "#/";

const refFollow = (document: McpJsonObject, ref: string): unknown =>
	ref
		.slice(refPrefix.length)
		.split("/")
		.map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
		.reduce<unknown>(
			(node, key) => (mcpSchemaIsObject(node) ? node[key] : undefined),
			document,
		);

const nodeResolve = ({
	document,
	node,
	seen,
}: {
	readonly document: McpJsonObject;
	readonly node: unknown;
	readonly seen: readonly string[];
}): unknown => {
	if (Array.isArray(node)) {
		return node.map((item) => nodeResolve({ document, node: item, seen }));
	}
	if (!mcpSchemaIsObject(node)) {
		return node;
	}
	const ref = node["$ref"];
	if (typeof ref === "string") {
		if (!ref.startsWith(refPrefix)) {
			throw new TypeError(
				`mcpSchemaResolve: $ref must start with "#/", found "${ref}"`,
			);
		}
		if (seen.includes(ref)) {
			throw new TypeError(`mcpSchemaResolve: $ref "${ref}" is a cycle`);
		}
		const target = refFollow(document, ref);
		if (target === undefined) {
			throw new TypeError(`mcpSchemaResolve: $ref "${ref}" points at nothing`);
		}
		return nodeResolve({ document, node: target, seen: [...seen, ref] });
	}
	return Object.fromEntries(
		Object.entries(node).map(([key, value]) => [
			key,
			nodeResolve({ document, node: value, seen }),
		]),
	);
};

/**
 * Copies `node` with every local `$ref` replaced by the schema it points at, so a tool's input
 * schema stands alone and a client never needs the OpenAPI document. Throws `TypeError` on a
 * reference outside the document (`http://...`), a reference that points at nothing, and a
 * cycle, because a tool's schema must be a finite tree.
 */
export const mcpSchemaResolve = (
	document: McpJsonObject,
	node: unknown,
): unknown => nodeResolve({ document, node, seen: [] });
