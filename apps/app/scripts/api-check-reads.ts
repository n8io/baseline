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
