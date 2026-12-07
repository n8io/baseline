// A one-time reading of api-check's base document (origin/main), for the release that moved reads
// with input from GET to QUERY.

type Parameter = {
	in?: unknown;
	name?: unknown;
	required?: unknown;
	schema?: unknown;
};

// A base document built before reads with input became QUERY routes lists each as a GET with query
// parameters. The router still answers that GET with the same fields (httpRouterCreate), so the
// base is read as the QUERY it now is: the query parameters become the fields of a JSON body.
// Delete this once every Project is on app@22.0.0 or later.
export const apiCheckReadsAsQueries = (document: unknown): unknown => {
	const { paths = {}, ...rest } = document as {
		paths?: Record<string, Record<string, unknown>>;
	};
	return {
		...rest,
		// 3.2 is the first version with the `query` key.
		openapi: "3.2.0",
		paths: Object.fromEntries(
			Object.entries(paths).map(([path, item]) => {
				const { get, ...others } = item ?? {};
				const { parameters = [], ...operation } = (get ?? {}) as {
					parameters?: Parameter[];
				};
				const fields = parameters.filter(
					(parameter) => parameter.in === "query",
				);
				if (fields.length === 0 || "query" in others) return [path, item];
				const kept = parameters.filter((parameter) => parameter.in !== "query");
				return [
					path,
					{
						...others,
						query: {
							...operation,
							...(kept.length > 0 ? { parameters: kept } : {}),
							requestBody: {
								content: {
									"application/json": {
										schema: {
											properties: Object.fromEntries(
												fields.map(({ name, schema }) => [name, schema]),
											),
											required: fields
												.filter((parameter) => parameter.required === true)
												.map(({ name }) => name),
											type: "object",
										},
									},
								},
								required: true,
							},
						},
					},
				];
			}),
		),
	};
};

type Schema = Record<string, unknown>;

const schemaIs = (value: unknown): value is Schema =>
	typeof value === "object" && value !== null && !Array.isArray(value);

// A `sort` that was one string from an enum, as the array of one it became.
const sortAsList = (sort: Schema): Schema => {
	const { default: fallback, description, enum: values, ...rest } = sort;
	return {
		...rest,
		...(description === undefined ? {} : { description }),
		...(fallback === undefined ? {} : { default: [fallback] }),
		items: { enum: values, type: "string" },
		// The base took exactly one sort.
		maxItems: 1,
		minItems: 1,
		type: "array",
	};
};

const stringSortIs = (sort: unknown): sort is Schema =>
	schemaIs(sort) && sort["type"] === "string" && Array.isArray(sort["enum"]);

const sortsAsLists = (node: unknown): unknown => {
	if (Array.isArray(node)) return node.map(sortsAsLists);
	if (!schemaIs(node)) return node;
	return Object.fromEntries(
		Object.entries(node).map(([key, value]) => {
			if (key === "properties" && schemaIs(value)) {
				return [
					key,
					Object.fromEntries(
						Object.entries(value).map(([name, property]) => [
							name,
							name === "sort" && stringSortIs(property)
								? sortAsList(property)
								: sortsAsLists(property),
						]),
					),
				];
			}
			return [key, sortsAsLists(value)];
		}),
	);
};

// A base document built before a list's `sort` became an ordered list of fields (ADR 0015) holds
// one string from an enum, where `sort` is now an array of the enum's strings. The base is read as
// the array of one it became, so the move itself is not a breaking change: adding fields to the
// enum and allowing more sorts is still checked as usual. Delete this once every Project is on the
// app release that made the change.
export const apiCheckReadsSortAsList = (document: unknown): unknown =>
	sortsAsLists(document);
