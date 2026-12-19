/** A JSON value read from the OpenAPI document, narrowed to a plain object. */
export type McpJsonObject = { readonly [key: string]: unknown };

/** True for a plain JSON object (not null, not an array). */
export const mcpSchemaIsObject = (value: unknown): value is McpJsonObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);
