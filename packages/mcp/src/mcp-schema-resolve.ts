import { sharedOpenapiRefFollow } from "@n8io/baseline-shared";
import {
	type McpJsonObject,
	mcpSchemaIsObject,
} from "./mcp-schema-is-object.ts";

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
	if (typeof node["$ref"] === "string") {
		const target = sharedOpenapiRefFollow({
			caller: "mcpSchemaResolve",
			document,
			node,
			seen,
		});
		return nodeResolve({ document, node: target.node, seen: target.seen });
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
