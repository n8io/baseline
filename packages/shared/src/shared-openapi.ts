type SharedOpenapiNode = Readonly<Record<string, unknown>>;

// `query` is OpenAPI 3.2's key for the QUERY method (RFC 10008).
const methods = [
	"delete",
	"get",
	"head",
	"options",
	"patch",
	"post",
	"put",
	"query",
];

const isObject = (value: unknown): value is SharedOpenapiNode =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const objectOf = (value: unknown): SharedOpenapiNode =>
	isObject(value) ? value : {};

const listOf = (value: unknown): readonly unknown[] =>
	Array.isArray(value) ? value : [];

/**
 * Follows the local `$ref` chain (`#/components/schemas/Foo`) starting at `node`, and returns the
 * node it ends at with every reference taken, added to `seen`. A node without a `$ref` comes back
 * as it is. Throws `TypeError`, naming `caller`, on a reference outside the document, one that
 * points at nothing, and one already in `seen` (a cycle).
 */
export const sharedOpenapiRefFollow = ({
	caller,
	document,
	node,
	seen,
}: {
	readonly caller: string;
	readonly document: Readonly<Record<string, unknown>>;
	readonly node: unknown;
	readonly seen?: readonly string[] | null;
}): { readonly node: unknown; readonly seen: readonly string[] } => {
	const taken = seen ?? [];
	const ref = isObject(node) ? node["$ref"] : undefined;
	if (typeof ref !== "string") {
		return { node, seen: taken };
	}
	if (!ref.startsWith("#/")) {
		throw new TypeError(`${caller}: $ref must start with "#/", found "${ref}"`);
	}
	if (taken.includes(ref)) {
		throw new TypeError(`${caller}: $ref "${ref}" is a cycle`);
	}
	const target = ref
		.slice("#/".length)
		.split("/")
		.map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
		.reduce<unknown>(
			(parent, key) => (isObject(parent) ? parent[key] : undefined),
			document,
		);
	if (target === undefined) {
		throw new TypeError(`${caller}: $ref "${ref}" points at nothing`);
	}
	return sharedOpenapiRefFollow({
		caller,
		document,
		node: target,
		seen: [...taken, ref],
	});
};

/**
 * Every operation of an OpenAPI document, path by path, each path's methods in alphabetical order.
 * A path item behind a `$ref` is followed.
 * Throws `TypeError` on a remote, dangling or cyclic `$ref`.
 */
export const sharedOpenapiOperationsRead = ({
	caller,
	document,
}: {
	readonly caller: string;
	readonly document: Readonly<Record<string, unknown>>;
}): readonly {
	readonly method: string;
	readonly operation: Readonly<Record<string, unknown>>;
	readonly path: string;
	readonly pathItem: Readonly<Record<string, unknown>>;
}[] =>
	Object.entries(objectOf(document["paths"])).flatMap(([path, value]) => {
		const pathItem = objectOf(
			sharedOpenapiRefFollow({ caller, document, node: value }).node,
		);
		return methods
			.filter((method) => isObject(pathItem[method]))
			.map((method) => ({
				method,
				operation: objectOf(pathItem[method]),
				path,
				pathItem,
			}));
	});

// The methods whose requests carry their arguments in the query, never in a body.
const sharedOpenapiNoBodyMethods: readonly string[] = [
	"delete",
	"get",
	"head",
	"options",
];

/** Whether a request with this HTTP method (any case) sends its operation's request body. */
export const sharedOpenapiBodyIsSent = (method: string): boolean =>
	!sharedOpenapiNoBodyMethods.includes(method.toLowerCase());

/**
 * What one operation takes. `parameters` are the path item's and the operation's, each `$ref`
 * followed; an operation's parameter replaces the path item's one with the same `in` and name.
 * `body.media` is the request body's JSON type (`application/json` or `+json`), else its first type,
 * else `null`; `body.json` says which of the first two it was. `body.schema` is as written, so it
 * may still be a `$ref`. A method that sends no body (see `sharedOpenapiBodyIsSent`) reads with no
 * body: `json` false, `media` null, `schema` undefined.
 * Throws `TypeError` on a remote, dangling or cyclic `$ref`.
 */
export const sharedOpenapiInputRead = ({
	caller,
	document,
	method,
	operation,
	pathItem,
}: {
	readonly caller: string;
	readonly document: Readonly<Record<string, unknown>>;
	readonly method: string;
	readonly operation: Readonly<Record<string, unknown>>;
	readonly pathItem: Readonly<Record<string, unknown>>;
}): {
	readonly body: {
		readonly json: boolean;
		readonly media: string | null;
		readonly required: boolean;
		readonly schema: unknown;
	};
	readonly parameters: readonly Readonly<Record<string, unknown>>[];
} => {
	const follow = (node: unknown): SharedOpenapiNode =>
		objectOf(sharedOpenapiRefFollow({ caller, document, node }).node);
	const parameters = [
		...new Map(
			[
				...listOf(pathItem["parameters"]),
				...listOf(operation["parameters"]),
			].map((value) => {
				const parameter = follow(value);
				return [`${parameter["in"]} ${parameter["name"]}`, parameter];
			}),
		).values(),
	];
	if (!sharedOpenapiBodyIsSent(method)) {
		return {
			body: { json: false, media: null, required: false, schema: undefined },
			parameters,
		};
	}
	const requestBody = follow(operation["requestBody"]);
	const content = follow(requestBody["content"]);
	const types = Object.keys(content);
	const jsonType = types.find(
		(type) => type === "application/json" || type.endsWith("+json"),
	);
	const media = jsonType ?? types[0] ?? null;
	return {
		body: {
			json: jsonType !== undefined,
			media,
			required: requestBody["required"] === true,
			schema: media === null ? undefined : follow(content[media])["schema"],
		},
		parameters,
	};
};
