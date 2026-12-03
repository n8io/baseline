// The request-shape rules of docs/agents/api.md, read off an OpenAPI document: which methods a route
// may use and where its input goes. Pure, so the rules have their own cases (api-shape.test.ts) and
// test/integration/server-wiring.test.ts runs them on the app's real document.

type ApiShapeOperation = {
	parameters?: readonly { in?: string; name?: string }[];
	requestBody?: { content?: Record<string, unknown>; required?: boolean };
};

/** The part of an OpenAPI document `apiShapeProblems` reads. */
export type ApiShapeDocument = {
	paths?: Record<string, Record<string, unknown>>;
};

// A path item's other keys, which are not operations.
const pathItemFields = [
	"$ref",
	"additionalOperations",
	"description",
	"parameters",
	"servers",
	"summary",
];
const methods = ["delete", "get", "patch", "post", "put", "query"];
const methodsWithBody = ["patch", "post", "put", "query"];
const methodsBodyRequired = ["patch", "put", "query"];

const operationProblems = ({
	method,
	operation,
	path,
}: {
	method: string;
	operation: ApiShapeOperation;
	path: string;
}): string[] => {
	if (!methods.includes(method)) {
		return ["the method is not GET, QUERY, POST, PUT, PATCH or DELETE"];
	}
	const body = operation.requestBody;
	return [
		...(operation.parameters ?? [])
			.filter((parameter) => parameter.in === "query")
			.map(
				({ name }) =>
					`query parameter ${name}: no route declares one; a read's input is a QUERY's body, which the router also takes from a GET's query string, and a write's input is its body`,
			),
		...(body !== undefined && !methodsWithBody.includes(method)
			? ["a GET or DELETE takes no request body; a read with input is a QUERY"]
			: []),
		...(methodsBodyRequired.includes(method) && body === undefined
			? ["a PUT, PATCH or QUERY needs a request body"]
			: []),
		...(body !== undefined &&
		methodsWithBody.includes(method) &&
		body.required !== true
			? [
					"set `required: true` on the request body, or a request without one skips validation",
				]
			: []),
		...(method === "patch" &&
		body !== undefined &&
		!Object.keys(body.content ?? {}).includes("application/merge-patch+json")
			? [
					"a PATCH body is a JSON Merge Patch: declare it as `application/merge-patch+json`",
				]
			: []),
		...(method === "post" && path.endsWith("}")
			? [
					"a POST never targets one resource: PATCH changes it, PUT replaces it, and a business verb is POST /<things>/{<thing>Id}/<verb>",
				]
			: []),
	];
};

/** Every way `document`'s operations break the request-shape rules, as `<METHOD> <path>: <problem>`. */
export const apiShapeProblems = (document: ApiShapeDocument): string[] =>
	Object.entries(document.paths ?? {}).flatMap(([path, item]) =>
		Object.entries(item)
			.filter(([key]) => !pathItemFields.includes(key) && !key.startsWith("x-"))
			.flatMap(([method, operation]) =>
				operationProblems({
					method,
					operation: operation as ApiShapeOperation,
					path,
				}).map((problem) => `${method.toUpperCase()} ${path}: ${problem}`),
			),
	);
