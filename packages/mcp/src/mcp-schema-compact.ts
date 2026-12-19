import { mcpBudget } from "./mcp-budget.ts";
import { mcpSchemaIsObject } from "./mcp-schema-is-object.ts";
import { mcpTextShorten } from "./mcp-text-shorten.ts";

// Keywords that cost a model tokens on every `tools/list` and that the API checks again on the
// call: a bad value comes back as an error the model can read.
const dropped = new Set([
	"$comment",
	"default",
	"example",
	"examples",
	"format",
	"maxItems",
	"maxLength",
	"minItems",
	"minLength",
	"pattern",
	"title",
]);

/**
 * A copy of a JSON Schema without what only validates or decorates (`pattern`, `default`,
 * `examples`, `title`, length and item limits) and with each `description` cut to its first
 * sentence. Keeps what a model needs to build a call: `type`, `properties`, `required`, `enum`,
 * `items`, `minimum`, `maximum` and the combinators.
 */
export const mcpSchemaCompact = (node: unknown): unknown => {
	if (Array.isArray(node)) return node.map(mcpSchemaCompact);
	if (!mcpSchemaIsObject(node)) return node;
	return Object.fromEntries(
		Object.entries(node)
			// `properties` is mapped by name below, so a property called `title` is never dropped here.
			.filter(([key]) => !dropped.has(key))
			.map(([key, value]) => [
				key,
				key === "properties" && mcpSchemaIsObject(value)
					? Object.fromEntries(
							Object.entries(value).map(([name, schema]) => [
								name,
								mcpSchemaCompact(schema),
							]),
						)
					: key === "description" && typeof value === "string"
						? mcpTextShorten({ max: mcpBudget.descriptionChars, text: value })
						: mcpSchemaCompact(value),
			]),
	);
};
