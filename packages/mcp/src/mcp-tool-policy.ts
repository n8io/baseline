/**
 * Which operations become tools. Every operation that only reads (GET, HEAD, OPTIONS, QUERY) is a tool
 * with no setup. An operation that changes data is a tool only when its `operationId` is in
 * `writes`; the list is empty by default, so adding an operation to the API never exposes a
 * write.
 */
export type McpToolPolicy = {
	readonly writes: readonly string[];
};
