// The architecture rules as pure checks over source files. Imports come from
// es-module-lexer; everything else is a regular expression over the source text.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { init, parse } from "es-module-lexer";
import { parseAst, transformWithOxc } from "vite";

export type ArchitectureImport = {
	specifier: string;
	// App-relative path for #imports and relative imports; the specifier itself for packages.
	target: string;
	typeOnly: boolean;
};

export type ArchitectureFile = {
	path: string;
	source: string;
	imports: ArchitectureImport[];
};

export type ArchitectureRule = (files: ArchitectureFile[]) => string[];

const aliasDirs: [string, string][] = [
	["#contexts/", "src/contexts/"],
	["#ui/", "src/ui/"],
];
const aliasFiles: Record<string, string> = {
	"#authn": "src/authn.ts",
	"#env": "src/env.ts",
};

const importTarget = (from: string, specifier: string): string => {
	if (specifier.startsWith(".")) {
		return path.posix.join(path.posix.dirname(from), specifier);
	}
	const file = aliasFiles[specifier];
	if (file) return file;
	for (const [alias, dir] of aliasDirs) {
		if (specifier.startsWith(alias)) return dir + specifier.slice(alias.length);
	}
	return specifier;
};

export const architectureFileCreate = async (
	filePath: string,
	source: string,
): Promise<ArchitectureFile> => {
	await init();
	// The lexer reads TypeScript but not JSX, so .tsx goes through Vite's transform first.
	const code = filePath.endsWith(".tsx")
		? // Like verbatimModuleSyntax: an unused value import still loads at runtime, so it stays.
			(
				await transformWithOxc(source, filePath, {
					typescript: { onlyRemoveTypeImports: true },
				})
			).code
		: source;
	const [records] = parse(code, filePath);
	const imports = records.flatMap((record) =>
		record.type === "import-meta" || record.specifier === undefined
			? []
			: [
					{
						specifier: record.specifier,
						target: importTarget(filePath, record.specifier),
						typeOnly:
							record.type === "dynamic"
								? record.probablyTypeOnly
								: record.typeOnly,
					},
				],
	);
	// The transform drops `import type` lines, so .tsx type-only imports are read from the source.
	const typeImports = filePath.endsWith(".tsx")
		? [
				...source.matchAll(
					/^\s*(?:import|export)\s+type\s[^;]*?\bfrom\s*["']([^"']+)["']/gm,
				),
			].map((m) => ({
				specifier: m[1] ?? "",
				target: importTarget(filePath, m[1] ?? ""),
				typeOnly: true,
			}))
		: [];
	return { imports: [...imports, ...typeImports], path: filePath, source };
};

// Every .ts and .tsx file under <appRoot>/src, except generated declarations.
export const architectureSrcRead = async (
	appRoot: string,
): Promise<ArchitectureFile[]> => {
	const names = readdirSync(path.join(appRoot, "src"), { recursive: true })
		.map((name) => `src/${String(name).split(path.sep).join("/")}`)
		.filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".d.ts"))
		.sort();
	return Promise.all(
		names.map((name) =>
			architectureFileCreate(
				name,
				readFileSync(path.join(appRoot, name), "utf8"),
			),
		),
	);
};

// A30: what a function does to its inputs. A walk over the syntax tree (Vite's parser, which reads
// TypeScript) finds a function that assigns to a property of a parameter, deletes one, or calls
// push, pop, shift, unshift, splice, sort, reverse, fill or copyWithin on a parameter or one of its
// properties, or hands a parameter to Object.assign. A parameter is any name a function's parameter
// list declares, destructured ones too, and a closure inside the function counts. Map and Set
// methods are not listed: ports use them on purpose.
type AstNode = {
	type: string;
	start: number;
	end: number;
	argument?: unknown;
	arguments?: unknown;
	body?: unknown;
	callee?: unknown;
	computed?: unknown;
	elements?: unknown;
	expression?: unknown;
	id?: unknown;
	init?: unknown;
	left?: unknown;
	name?: unknown;
	object?: unknown;
	operator?: unknown;
	parameter?: unknown;
	params?: unknown;
	properties?: unknown;
	property?: unknown;
	value?: unknown;
	[key: string]: unknown;
};
const astNodeIs = (value: unknown): value is AstNode =>
	typeof value === "object" &&
	value !== null &&
	typeof (value as { type?: unknown }).type === "string";
const functionTypes = new Set([
	"ArrowFunctionExpression",
	"FunctionDeclaration",
	"FunctionExpression",
]);
const mutatingMethods = new Set([
	"copyWithin",
	"fill",
	"pop",
	"push",
	"reverse",
	"shift",
	"sort",
	"splice",
	"unshift",
]);
// The names a binding pattern declares: `a`, `{ a, b: [c] }`, `a = 1`, `...rest`.
const patternNames = (node: unknown): string[] => {
	if (!astNodeIs(node)) return [];
	switch (node.type) {
		case "Identifier":
			return [String(node.name)];
		case "AssignmentPattern":
			return patternNames(node.left);
		case "RestElement":
			return patternNames(node.argument);
		case "TSParameterProperty":
			return patternNames(node.parameter);
		case "ArrayPattern":
			return (node.elements as unknown[]).flatMap(patternNames);
		case "ObjectPattern":
			return (node.properties as AstNode[]).flatMap((p) =>
				patternNames(p.type === "Property" ? p.value : p),
			);
		default:
			return [];
	}
};
// `a.b[c].d` and `a?.b` lead back to `a`; anything else (a call, a literal) leads nowhere.
const memberRoot = (node: unknown): string | undefined => {
	if (!astNodeIs(node)) return undefined;
	if (node.type === "ChainExpression") return memberRoot(node.expression);
	if (
		node.type === "TSNonNullExpression" ||
		node.type === "TSAsExpression" ||
		node.type === "TSSatisfiesExpression"
	) {
		return memberRoot(node.expression);
	}
	if (node.type !== "MemberExpression") return undefined;
	let object: unknown = node.object;
	while (astNodeIs(object)) {
		if (object.type === "MemberExpression") object = object.object;
		else if (object.type === "ChainExpression") object = object.expression;
		else if (object.type === "TSNonNullExpression") object = object.expression;
		else break;
	}
	return astNodeIs(object) && object.type === "Identifier"
		? String(object.name)
		: undefined;
};
// The names a function body declares itself (not its parameters), so a local that reuses a
// parameter's name from an outer function is not mistaken for it. Nested functions are skipped.
const localNames = (node: unknown): string[] => {
	if (!astNodeIs(node)) return [];
	if (node.type === "VariableDeclarator") {
		return [...patternNames(node.id), ...localNames(node.init)];
	}
	if (functionTypes.has(node.type)) {
		return node.type === "FunctionDeclaration" && astNodeIs(node.id)
			? [String(node.id.name)]
			: [];
	}
	return Object.values(node).flatMap((v) =>
		Array.isArray(v) ? v.flatMap(localNames) : localNames(v),
	);
};

type Mutation = { at: number; what: string };
const mutationsFind = (root: unknown): Mutation[] => {
	const found: Mutation[] = [];
	const visit = (
		node: unknown,
		scopes: { locals: Set<string>; params: Set<string> }[],
	): void => {
		if (Array.isArray(node)) {
			for (const child of node) visit(child, scopes);
			return;
		}
		if (!astNodeIs(node)) return;
		let inner = scopes;
		if (functionTypes.has(node.type)) {
			const params = new Set((node.params as unknown[]).flatMap(patternNames));
			const locals = new Set(localNames(node.body));
			for (const name of params) locals.delete(name);
			inner = [...scopes, { locals, params }];
		}
		const isParam = (name: string | undefined): boolean => {
			for (const scope of inner.toReversed()) {
				if (name === undefined) return false;
				if (scope.locals.has(name)) return false;
				if (scope.params.has(name)) return true;
			}
			return false;
		};
		const report = (target: unknown, what: string) => {
			const name = memberRoot(target);
			if (name !== undefined && isParam(name)) {
				found.push({
					at: node.start,
					what: `${what} of the parameter ${name}`,
				});
			}
		};
		if (
			node.type === "AssignmentExpression" ||
			node.type === "UpdateExpression"
		) {
			report(
				node.type === "UpdateExpression" ? node.argument : node.left,
				"assigns to a property",
			);
		} else if (node.type === "UnaryExpression" && node.operator === "delete") {
			report(node.argument, "deletes a property");
		} else if (node.type === "CallExpression") {
			const callee = astNodeIs(node.callee) ? node.callee : undefined;
			const target =
				callee?.type === "ChainExpression" ? callee.expression : callee;
			if (
				astNodeIs(target) &&
				target.type === "MemberExpression" &&
				astNodeIs(target.property) &&
				target.property.type === "Identifier" &&
				target.computed !== true &&
				mutatingMethods.has(String(target.property.name))
			) {
				const method = String(target.property.name);
				const root = memberRoot(target);
				if (root !== undefined && isParam(root)) {
					found.push({
						at: node.start,
						what: `calls ${method}() on the parameter ${root}`,
					});
				}
			}
			const args = node.arguments as unknown[];
			if (
				astNodeIs(target) &&
				target.type === "MemberExpression" &&
				memberText(target) === "Object.assign" &&
				isParam(memberRoot({ type: "MemberExpression", object: args[0] }))
			) {
				found.push({
					at: node.start,
					what: `calls Object.assign() on the parameter ${memberRoot({ type: "MemberExpression", object: args[0] })}`,
				});
			}
		}
		for (const value of Object.values(node)) visit(value, inner);
	};
	visit(root, []);
	return found;
};
const memberText = (node: AstNode): string =>
	astNodeIs(node.object) &&
	node.object.type === "Identifier" &&
	astNodeIs(node.property) &&
	node.property.type === "Identifier"
		? `${String(node.object.name)}.${String(node.property.name)}`
		: "";

// A37: no outside call inside a transaction. A walk over the same syntax tree finds the callback of
// a `ports.<name>Transaction(...)` call (or `<name>Transaction(...)` when the Use case destructures
// its ports) and, inside it, any call on the outer ports other than the clock's `now` (a nested
// transaction included), any `fetch`, and any `Promise.all` or `allSettled` that uses the callback's
// parameter. Other calls on that parameter are the transaction's ports and never count. A ports
// object that is aliased (`const p = ports`, `const { fooCache } = ports`) is not followed, nor is
// an aliased transaction or an array of promises built before its `Promise.all`.
type OutsideCall = { at: number; why: string };
const callChainOf = (callee: unknown): string[] => {
	const names: string[] = [];
	let node: unknown = callee;
	while (astNodeIs(node)) {
		if (node.type === "ChainExpression") node = node.expression;
		else if (node.type === "TSNonNullExpression") node = node.expression;
		else if (node.type === "MemberExpression") {
			if (
				node.computed === true ||
				!astNodeIs(node.property) ||
				node.property.type !== "Identifier"
			) {
				return [];
			}
			names.unshift(String(node.property.name));
			node = node.object;
		} else {
			return node.type === "Identifier" ? [String(node.name), ...names] : [];
		}
	}
	return [];
};
// Whether the tree calls a transaction port, or hands one to a call: what a fan-out runs at once.
const transactionUsed = (node: unknown, own: Set<string>): boolean => {
	if (Array.isArray(node)) {
		return node.some((child) => transactionUsed(child, own));
	}
	if (!astNodeIs(node)) return false;
	if (
		node.type === "CallExpression" &&
		[node.callee, ...(node.arguments as unknown[])].some((part) =>
			own.has(callChainOf(part)[0] ?? ""),
		)
	) {
		return true;
	}
	return Object.values(node).some((value) => transactionUsed(value, own));
};
const outsideCallsFind = (
	callback: AstNode,
	ports: { names: string[]; object: boolean },
): OutsideCall[] => {
	const own = new Set((callback.params as unknown[]).flatMap(patternNames));
	const found: OutsideCall[] = [];
	const visit = (node: unknown): void => {
		if (Array.isArray(node)) {
			for (const child of node) visit(child);
			return;
		}
		if (!astNodeIs(node)) return;
		if (node.type === "CallExpression") {
			const chain = callChainOf(node.callee);
			const [root = "", first = ""] = chain;
			const port = ports.object ? first : root;
			const depth = ports.object ? 3 : 2;
			const text = chain.join(".");
			const portCall =
				ports.names.includes(root) &&
				// A transaction is the port itself: `ports.barTransaction(...)`.
				chain.length >= (port.endsWith("Transaction") ? depth - 1 : depth) &&
				!(port.endsWith("Clock") && chain.at(-1) === "now");
			const fetchCall = text === "fetch" || text === "globalThis.fetch";
			if ((portCall || fetchCall) && !own.has(root)) {
				found.push({ at: node.start, why: `${text}() runs inside` });
			} else if (
				(text === "Promise.all" || text === "Promise.allSettled") &&
				transactionUsed(node.arguments, own)
			) {
				found.push({ at: node.start, why: `${text}() fans out over` });
			}
		}
		for (const value of Object.values(node)) visit(value);
	};
	visit(callback.body);
	return found;
};
const functionNodeIs = (value: unknown): value is AstNode =>
	astNodeIs(value) && functionTypes.has(value.type);
const transactionCallsFind = (root: unknown): OutsideCall[] => {
	const found = new Map<number, OutsideCall>();
	const visit = (node: unknown, functions: AstNode[]): void => {
		if (Array.isArray(node)) {
			for (const child of node) visit(child, functions);
			return;
		}
		if (!astNodeIs(node)) return;
		if (node.type === "CallExpression") {
			const [root = "", second, ...rest] = callChainOf(node.callee);
			const object = second !== undefined && rest.length === 0;
			const name = object ? second : root;
			const callback = (node.arguments as unknown[]).find(functionNodeIs);
			if (callback && name.endsWith("Transaction")) {
				// `ports.fooTransaction(...)`: the ports are `ports`. `fooTransaction(...)`: the ports are
				// every name the parameter that destructures `fooTransaction` declares.
				const declaring = functions
					.toReversed()
					.flatMap((fn) => fn.params as unknown[])
					.find((param) => patternNames(param).includes(name));
				const names = object ? [root] : patternNames(declaring);
				for (const call of outsideCallsFind(callback, { names, object })) {
					found.set(call.at, call);
				}
			}
		}
		const inner = functionNodeIs(node) ? [...functions, node] : functions;
		for (const value of Object.values(node)) visit(value, inner);
	};
	visit(root, []);
	return [...found.values()];
};
// Where a path sits: its context, and the context-relative parts (`["domain", "bar.ts"]`).
const contextOf = (p: string): string | undefined =>
	/^src\/contexts\/([^/]+)\//.exec(p)?.[1];
const partsOf = (p: string): string[] => p.split("/").slice(3);
// A layer is "interface" (index.ts, which builds the context from all the others), "root" (the
// other files beside it), "domain", "application", "adapters/inbound", "adapters/outbound" or "testing".
const layerOfParts = (parts: string[]): string | undefined => {
	if (parts.length === 1) return parts[0] === "index.ts" ? "interface" : "root";
	return parts[0] === "adapters" && parts.length > 2
		? `adapters/${parts[1]}`
		: parts[0];
};
const layerOf = (p: string): string | undefined =>
	contextOf(p) ? layerOfParts(partsOf(p)) : undefined;
const testIs = (p: string): boolean => /\.test\.tsx?$/.test(p);
// A context's testing/ folder: helpers its tests share. Production code never imports it (A24).
const testingIs = (p: string): boolean => layerOf(p) === "testing";
// src/domain/: pure code the domain/ of several contexts share.
const sharedDomainIs = (p: string): boolean =>
	p.startsWith("src/domain/") && !testIs(p);
// A wiring file: the one place per piece that names a vendor.
const openFileIs = (p: string): boolean => /^src\/[a-z-]+-open\.ts$/.test(p);
// application/ holds the Use cases and ports.ts, the ports they take.
const applicationUseCaseIs = (p: string): boolean =>
	layerOf(p) === "application" &&
	!testIs(p) &&
	!p.endsWith("/application/ports.ts");
const contextsOf = (files: ArchitectureFile[]): string[] => [
	...new Set(files.flatMap((f) => contextOf(f.path) ?? [])),
];
const camel = (kebab: string): string =>
	kebab.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const snake = (kebab: string): string => kebab.replaceAll("-", "_");
// The upstream an ACL file reads: src/contexts/<context>/adapters/outbound/<context>-<upstream>-acl.ts
// (or its test).
const aclOf = (p: string): string | undefined => {
	const context = contextOf(p);
	if (!context) return undefined;
	return new RegExp(
		`^src/contexts/${context}/adapters/outbound/${context}-(.+)-acl(?:\\.test)?\\.ts$`,
	).exec(p)?.[1];
};
const tableIs = (p: string): boolean =>
	/^src\/contexts\/[^/]+\/adapters\/outbound\/[^/]+-table\.ts$/.test(p);
// A context's Models: a Model schema in domain/ with its own table in adapters/outbound/. A table
// with no domain/ file of its name (a projection) is not one. structure.test.ts reads it too.
export const architectureModelsFind = (
	paths: string[],
	context: string,
): string[] => {
	const table = new RegExp(
		`^src/contexts/${context}/adapters/outbound/([^/]+)-table\\.ts$`,
	);
	return paths.flatMap((p) => {
		const name = table.exec(p)?.[1];
		return name && paths.includes(`src/contexts/${context}/domain/${name}.ts`)
			? [name]
			: [];
	});
};
// Every context's Models, read once per rule: finding them goes through every path.
const modelsByContextFind = (
	files: ArchitectureFile[],
): ReadonlyMap<string, string[]> => {
	const paths = files.map((f) => f.path);
	return new Map(
		contextsOf(files).map((context) => [
			context,
			architectureModelsFind(paths, context),
		]),
	);
};
// "sentry" ends English words (PresentryItem), so it names the vendor only where a word starts.
const vendorNameIs = (word: string): boolean =>
	/openpanel|launch-?darkly|flipt/i.test(word) ||
	/(?<![A-Za-z])sentry|Sentry|(?<![A-Z])SENTRY/.test(word);
// The entry points, as CONTEXT.md lists them: each file starts one process.
const roots = [
	"src/blocked-keys.ts",
	"src/migrate.ts",
	"src/seed.ts",
	"src/server.ts",
	"src/worker.ts",
];
// Where Use cases must not be built bare: contextsCreate and the entry points (a context's
// index.ts is checked too).
const useCasesBuilders = [...roots, "src/contexts.ts"];

// One message per offending import: `check` returns the reason, or undefined when allowed.
const importsCheck = ({
	check,
	fileIs,
	files,
}: {
	check: (found: {
		context: string | undefined;
		f: ArchitectureFile;
		imp: ArchitectureImport;
	}) => string | undefined;
	fileIs: (f: ArchitectureFile) => boolean;
	files: ArchitectureFile[];
}): string[] =>
	files.filter(fileIs).flatMap((f) =>
		f.imports.flatMap((imp) => {
			const reason = check({ context: contextOf(f.path), f, imp });
			return reason ? [`${f.path} imports ${imp.specifier}: ${reason}`] : [];
		}),
	);

// One message per regex match in the files `fileIs` selects.
const textCheck = ({
	fileIs,
	files,
	pattern,
	reason,
}: {
	fileIs: (f: ArchitectureFile) => boolean;
	files: ArchitectureFile[];
	pattern: RegExp;
	reason: (match: RegExpExecArray, f: ArchitectureFile) => string | undefined;
}): string[] =>
	files.filter(fileIs).flatMap((f) =>
		[...f.source.matchAll(pattern)].flatMap((match) => {
			const message = reason(match, f);
			return message ? [`${f.path}: ${message}`] : [];
		}),
	);

const sameContextParts = (
	imp: ArchitectureImport,
	context: string | undefined,
): string[] | undefined =>
	context && contextOf(imp.target) === context
		? partsOf(imp.target)
		: undefined;
// A23 reads every exported function. React Router's own export names, React hooks and
// components are exempt from all of it; `ok` and `err` are the result package's two constructors.
const leadingVerbs =
	"add|build|calculate|can|check|clear|close|compute|connect|convert|create|delete|fetch|find|format|get|handle|has|init|is|list|load|make|open|parse|read|register|remove|render|reset|run|save|send|set|should|sign|start|stop|update|validate|wait|write";
const frameworkNames = new Set([
	"action",
	"clientAction",
	"clientLoader",
	"clientMiddleware",
	"ErrorBoundary",
	"HydrateFallback",
	"Layout",
	"handle",
	"handleError",
	"headers",
	"instrumentations",
	"links",
	"loader",
	"meta",
	"middleware",
	"shouldRevalidate",
	"streamTimeout",
]);
const unscopedNames = new Set(["err", "ok"]);
const exemptIs = (name: string): boolean =>
	frameworkNames.has(name) || /^[A-Z]|^use[A-Z]/.test(name);
const exportedVerbFirst = new RegExp(
	`^export (?:const|let|function|async function) ((${leadingVerbs})([A-Z0-9]\\w*))`,
	"gm",
);
// `export const x = (…) =>`, `export const x: T = async <G>(…) =>` and `export function x(…)`.
const exportedFunction =
	/^export (?:const (\w+)(?:\s*:[^=]*)?\s*=\s*(?:async\s*)?(?:<[^=;]*?>\s*)?\(|(?:async )?function (\w+))/gm;
// The same, up to an explicit `boolean` or type-predicate return.
const exportedPredicate =
	/^export (?:const (\w+)(?:\s*:[^=]*)?\s*=\s*(?:async\s*)?|(?:async )?function (\w+)\s*)(?:<[^=;]*?>\s*)?\((?:[^()]|\([^()]*\))*\)\s*:\s*(?:boolean\b|\w+ is\b)/gm;
// A function named after the thing it returns builds that thing, so it ends in Create. A const
// typed as the thing (`httpErrorHandle: ErrorHandler = (…) =>`) is the thing, not its factory.
const exportedUntypedFunction =
	/^export (?:const (\w+)\s*=\s*(?:async\s*)?(?:<[^=;]*?>\s*)?\(|(?:async )?function (\w+))/gm;
const thingWords =
	/(Acl|Body|Cache|Column|Consumer|Handle|Handler|Hub|Memory|Middleware|Options|PgBoss|Pool|Ports|Postgres|Reader|Redis|Repository|Responses|Routes|Schedule|Schema|Transaction)$/;
// A23's file names: a file is named after what it exports, so its name and its exports tell you
// what is inside. Every value export (function, const, class, enum, or a name in an `export { … }`
// list; a type or interface is a companion of the value it describes and is not checked) starts with the file's name in camelCase (invoice-repository.ts
// exports invoiceRepositoryCreate and InvoiceRepository), so the file holds one subject. A plural
// name may hold exports that end in its singular (errors.ts: FooError). An outbound adapter's dot
// is a word break (invoice-repository.postgres.ts exports invoiceRepositoryPostgresCreate), React
// Router's .server/.client suffix is left out, and a test helper or rules file
// (<area>-test-<thing>.ts) is named after its area. A grab-bag name (utils, helpers, kit) names
// nothing, so it is banned. Not checked: tests, index.ts, a Package's subpath entries (named
// after the subpath, so without the package's name), the Template's scripts/ (commands named
// after their pnpm script), the entry points, an <model>-table.ts (the Model's Drizzle table),
// the generated SDK, and framework names.
const exportedNames =
	/^export (?:declare )?(?:abstract )?(?:(?:async )?(const|let|function\*?|class|enum|interface|type) (\w+)|(type )?\{([^}]*)\})/gm;
// A type or interface is a companion of the value it describes (SdkOptions beside sdkFetchCreate),
// so only a value export has to start with the file's name.
const exportedValuesOf = (source: string): string[] =>
	[...source.matchAll(exportedNames)].flatMap((m) => {
		if (m[2]) return m[1] === "type" || m[1] === "interface" ? [] : [m[2]];
		return m[3]
			? []
			: (m[4] ?? "")
					.split(",")
					.map((part) => part.trim())
					.filter((part) => part !== "" && !part.startsWith("type "))
					.map((part) => part.split(/\s+as\s+/).pop() ?? "");
	});
const vagueStems = new Set([
	"common",
	"constants",
	"helper",
	"helpers",
	"kit",
	"lib",
	"misc",
	"shared",
	"tools",
	"types",
	"util",
	"utils",
]);
const fileNameRoots = new Set([...roots, "src/flags.ts", "src/preload.ts"]);
const fileNamesAllowed: Record<string, string> = {
	"src/ui/context.ts":
		"React Router's context keys, one per bounded context, beside the load context that fills them",
	"clients/sdk/sdk-fetch.ts":
		"one SDK made once, and the typed sdkConfigure and orval's sdkFetch mutator both come from it",
	"src/env.ts": "varlock's generated ENV, imported everywhere as #env",
	"src/ui/lib/utils.ts":
		"shadcn/ui's own path: every component its CLI generates imports cn from @/lib/utils",
};
const fileNameChecked = (p: string): boolean => {
	const base = /([^/]+)\.tsx?$/.exec(p)?.[1] ?? "";
	const pkg = /^packages\/([^/]+)\/src\/[^/]+$/.exec(p)?.[1];
	return !(
		testIs(p) ||
		p.endsWith(".d.ts") ||
		base === "index" ||
		(pkg !== undefined && !base.startsWith(pkg)) ||
		/^(apps\/app\/)?scripts\//.test(p) ||
		/(^|\/)clients\/sdk\/sdk\.ts$/.test(p) ||
		fileNameRoots.has(p) ||
		base.endsWith("-table") ||
		Object.hasOwn(fileNamesAllowed, p)
	);
};
const lowerFirst = (name: string): string =>
	name.charAt(0).toLowerCase() + name.slice(1);
const capFirst = (name: string): string =>
	name.charAt(0).toUpperCase() + name.slice(1);
const singularOf = (stem: string): string =>
	stem.endsWith("ies") ? `${stem.slice(0, -3)}y` : stem.replace(/s$/, "");
export const architectureFileNamesCheck = (
	files: ArchitectureFile[],
): string[] =>
	files
		.filter((f) => fileNameChecked(f.path))
		.flatMap((f) => {
			const names = exportedValuesOf(f.source).filter(
				(name) => !frameworkNames.has(name) && !unscopedNames.has(name),
			);
			const [, base = "", extension = ".ts"] =
				/([^/]+?)(?:\.server|\.client)?(\.tsx?)$/.exec(f.path) ?? [];
			// A test helper or rules file (<area>-test-<thing>.ts) is named after its area.
			const stem = camel(
				base
					.replace(/^(.+?)-test-.+$/, "$1")
					.replace(/-types$/, "")
					.replaceAll(".", "-"),
			);
			if (vagueStems.has(stem)) {
				return [
					`${f.path}: ${base} names nothing; name the file after what it exports (${names.map(lowerFirst).join(", ") || "its subject"})`,
				];
			}
			const startsWithStem = (name: string) =>
				lowerFirst(name).startsWith(stem) &&
				/^([A-Z0-9]|$)/.test(lowerFirst(name).slice(stem.length));
			const lastWord = /[A-Z]?[a-z0-9]+$/.exec(stem)?.[0] ?? stem;
			const plural = lastWord.endsWith("s")
				? [capFirst(lastWord), capFirst(singularOf(lastWord))]
				: [];
			const offenders = names.filter(
				(name) =>
					!startsWithStem(name) &&
					!plural.some((suffix) => name.endsWith(suffix)),
			);
			if (offenders.length === 0) return [];
			// A Use case keeps its verb (invoice-create.ts); a factory drops Create.
			const primary = /\/application\//.test(f.path)
				? (offenders[0] ?? "")
				: (offenders[0] ?? "").replace(/Create$/, "");
			const kebab = primary
				.replaceAll(/([a-z0-9])([A-Z])/g, "$1-$2")
				.toLowerCase();
			return [
				`${f.path}: exports that do not start with ${stem} (${offenders.join(", ")}); move each into a file named after it (${kebab}${extension}), or rename it to start with ${stem}`,
			];
		});

// The scope a file's exports start with: its package (packages/<name>/src) or context.
const scopeOf = (p: string): string | undefined => {
	const pkg = /^packages\/([^/]+)\/src\//.exec(p)?.[1];
	const context = /(?:^|\/)src\/contexts\/([^/]+)\//.exec(p)?.[1];
	const scope = pkg ?? context;
	return scope ? camel(scope) : undefined;
};

// The names a file imports as values from its own context's domain/ or entry, or from src/domain/.
const sharedSchemaNames = (f: ArchitectureFile): string[] => {
	const context = contextOf(f.path);
	const names: string[] = [];
	for (const m of f.source.matchAll(
		/^import\s+\{([^}]*)\}\s*from\s*["']([^"']+)["']/gm,
	)) {
		const target = importTarget(f.path, m[2] ?? "");
		const parts = sameContextParts(
			{ specifier: m[2] ?? "", target, typeOnly: false },
			context,
		);
		if (
			parts?.[0] === "domain" ||
			parts?.join("/") === "index.ts" ||
			target?.startsWith("src/domain/")
		) {
			for (const part of (m[1] ?? "").split(",")) {
				if (/^\s*type\s/.test(part)) continue;
				const name = part
					.trim()
					.split(/\s+as\s+/)
					.pop();
				if (name) names.push(name);
			}
		}
	}
	return names;
};

// The functions a context's domain/ and src/domain/ export: its model functions and domain services.
const domainFunctionNames = (
	files: ArchitectureFile[],
	context: string,
): Set<string> =>
	new Set(
		files
			.filter(
				(f) =>
					sharedDomainIs(f.path) ||
					(contextOf(f.path) === context &&
						layerOf(f.path) === "domain" &&
						!testIs(f.path)),
			)
			.flatMap((f) =>
				[...f.source.matchAll(exportedFunction)].map((m) => m[1] ?? m[2] ?? ""),
			),
	);

// Adapters translate; the Model's model functions run only in Use cases.
const adapterDomainLogicImports = (
	files: ArchitectureFile[],
	layer: string,
): string[] =>
	files
		.filter((f) => layerOf(f.path) === layer && !testIs(f.path))
		.flatMap((f) => {
			const context = contextOf(f.path);
			const logic = domainFunctionNames(files, context ?? "");
			// A namespace import reaches every function, so it is refused outright.
			const namespaces = [
				...f.source.matchAll(
					/^import\s+\*\s+as\s+(\w+)\s+from\s*["']([^"']+)["']/gm,
				),
			].filter((m) => {
				const parts = sameContextParts(
					{
						specifier: m[2] ?? "",
						target: importTarget(f.path, m[2] ?? ""),
						typeOnly: false,
					},
					context,
				);
				return parts?.[0] === "domain" || parts?.join("/") === "index.ts";
			});
			return [
				...sharedSchemaNames(f).filter((name) => logic.has(name)),
				...namespaces.map((m) => `* as ${m[1]}`),
			].map(
				(name) =>
					`${f.path} imports ${name}: ${layer}/ holds no business logic; call a Use case that applies the model function, and have it return a derived value such as isOverdue beside the Model (docs/agents/api.md)`,
			);
		});

export const architectureRules: Record<string, ArchitectureRule> = {
	// A3 and A4's layer imports are Biome's (noRestrictedImports in biome.json). Left here: the domain's
	// functions (they need the names the domain exports), and a value import of an application/ file in
	// adapters/inbound/ (Biome cannot tell it from the type import that is allowed).
	A3: (files) => [
		...adapterDomainLogicImports(files, "adapters/inbound"),
		...importsCheck({
			files,
			fileIs: (f) => layerOf(f.path) === "adapters/inbound" && !testIs(f.path),
			check: ({ context, imp }) => {
				const parts = sameContextParts(imp, context);
				return parts && layerOfParts(parts) === "application" && !imp.typeOnly
					? "adapters/inbound/ imports only the types of application/; index.ts passes it the Use cases"
					: undefined;
			},
		}),
	],

	A4: (files) => adapterDomainLogicImports(files, "adapters/outbound"),

	// A6's context-to-context imports are Biome's; left here: only tests and test helpers build
	// contexts or open connections (Biome cannot tell a type import, which is fine, from a value one).
	A6: (files) =>
		importsCheck({
			files,
			fileIs: (f) => contextOf(f.path) !== undefined,
			check: ({ f, imp }) =>
				["src/contexts.ts", "src/connections.ts"].includes(imp.target) &&
				!imp.typeOnly &&
				!testIs(f.path) &&
				!testingIs(f.path) &&
				!/-test-[^/]*\.ts$/.test(f.path)
					? "inside a context only tests and test helpers build contexts or open connections; index.ts gets connections and upstream as arguments"
					: undefined,
		}),

	A11: (files) =>
		files
			.filter((f) => aclOf(f.path) !== undefined && !testIs(f.path))
			.flatMap((f) => {
				const upstream = aclOf(f.path) ?? "";
				const others = f.imports.filter(
					(imp) =>
						contextOf(imp.target) !== undefined &&
						contextOf(imp.target) !== contextOf(f.path),
				);
				const importMisses = others
					.filter(
						(imp) =>
							contextOf(imp.target) !== upstream ||
							partsOf(imp.target).join("/") !== "index.ts",
					)
					.map(
						(imp) =>
							`${f.path} imports ${imp.specifier}: an ACL reads one upstream, ${upstream}, through its index.ts`,
					);
				const callMisses = [
					...f.source.matchAll(
						new RegExp(`\\b(${camel(upstream)}[A-Z]\\w*)\\s*\\(`, "g"),
					),
				]
					.map((m) => m[1] ?? "")
					// The downstream's own names may start with the upstream's (customer-note reads customer).
					.filter(
						(name) =>
							!/(Get|List)$/.test(name) &&
							!name.startsWith(camel(contextOf(f.path) ?? "")),
					)
					.map(
						(name) =>
							`${f.path}: an ACL only reads, so it calls only *Get and *List Use cases, not ${name}; a change belongs in a Use case of the context that owns it`,
					);
				return [...importMisses, ...callMisses];
			}),

	A12: (files) => [
		...textCheck({
			files,
			fileIs: (f) =>
				contextOf(f.path) !== undefined &&
				["application/ports.ts", "domain/repositories.ts"].includes(
					partsOf(f.path).join("/"),
				),
			pattern: /\bclose\s*\??\s*[(:<]/g,
			reason: () =>
				"no port declares close; the entry points open and close connections",
		}),
		...textCheck({
			files,
			fileIs: (f) => contextOf(f.path) !== undefined && !testIs(f.path),
			pattern:
				/\b(new Pool|createClient|postgresPoolCreate|redisClientCreate|queueCreate)\(/g,
			reason: (m) =>
				`${m[1]}( opens a connection; the entry points own connections and pass them to <context>ContextCreate through src/contexts.ts`,
		}),
		...textCheck({
			files,
			fileIs: (f) => contextOf(f.path) !== undefined && !testIs(f.path),
			pattern: /\bcacheStoreRedisCreate\(/g,
			reason: () =>
				"cacheStoreRedisCreate( picks the cache's backend; src/cache-store-open.ts does that, and a context builds its cache on connections.cacheStore",
		}),
		...textCheck({
			files,
			fileIs: (f) => !testIs(f.path) && !openFileIs(f.path),
			pattern:
				/\b(analyticsOpenpanelCreate|cacheStoreRedisCreate|errorTrackingSentryCreate|liveHubRedisCreate|postgresPoolCreate|queueCreate|redisClientCreate)\(/g,
			reason: (m) =>
				`${m[1]}( picks a vendor and takes its settings; only the src/*-open.ts files do that`,
		}),
	],

	A13: (files) => [
		...textCheck({
			files,
			fileIs: (f) => !tableIs(f.path) && !testIs(f.path),
			pattern: /\bpgSchema\(|\bpgTable\(|\.table\(\s*["'`]/g,
			reason: () =>
				"tables live only in src/contexts/<context>/adapters/outbound/<model>-table.ts",
		}),
		...textCheck({
			files,
			fileIs: (f) => tableIs(f.path),
			pattern: /\bpgTable\b/g,
			reason: (_m, f) =>
				`no bare pgTable; define tables with pgSchema("${snake(contextOf(f.path) ?? "")}").table(...)`,
		}),
		...files
			.filter(
				(f) => tableIs(f.path) && !f.source.includes("// glossary-rename:"),
			)
			.flatMap((f) => {
				const schema = snake(contextOf(f.path) ?? "");
				return new RegExp(`\\bpgSchema\\(\\s*["'\`]${schema}["'\`]`).test(
					f.source,
				)
					? []
					: [
							`${f.path}: tables use pgSchema("${schema}"), named after the context folder; mark a deliberate rename with // glossary-rename: <why>`,
						];
			}),
		...importsCheck({
			files,
			fileIs: () => true,
			check: ({ context, imp }) => {
				const owner = tableIs(imp.target) ? contextOf(imp.target) : undefined;
				return owner && owner !== context
					? `another context's table is private to ${owner}; read ${owner} through an anti-corruption layer`
					: undefined;
			},
		}),
	],

	// Only for an Event its own context publishes: a Model that is never deleted needs no handler.
	A14: (files) => {
		const models = modelsByContextFind(files);
		const names = [
			...new Set([...models].flatMap(([context, own]) => [context, ...own])),
		];
		const deletedPublished = new Set(
			files.flatMap((f) => {
				const owner = contextOf(f.path);
				if (
					owner === undefined ||
					!["domain", "application"].includes(layerOf(f.path) ?? "") ||
					testIs(f.path)
				) {
					return [];
				}
				return [...f.source.matchAll(/["'`]([^"'`.\s]+)\.deleted["'`]/g)]
					.map((m) => m[1] ?? "")
					.filter(
						(name) => name === owner || models.get(owner)?.includes(name),
					);
			}),
		);
		return files
			.filter((f) => tableIs(f.path))
			.flatMap((f) => {
				const context = contextOf(f.path) ?? "";
				const handlers = files.filter(
					(c) =>
						c.path.startsWith(`src/contexts/${context}/adapters/inbound/`) &&
						c.path.endsWith("-handler.ts"),
				);
				// A column helper hoisted into a sibling adapters/outbound/ file still builds the column, so the
				// files the table imports from its own folder are read with it.
				const folder = f.path.slice(0, f.path.lastIndexOf("/") + 1);
				const imported = [
					...f.source.matchAll(/from\s+["'`]\.\/([^"'`]+?)(?:\.ts)?["'`]/g),
				]
					.map((m) => files.find((c) => c.path === `${folder}${m[1]}.ts`))
					.map((c) => c?.source ?? "");
				const source = [f.source, ...imported].join("\n");
				// Another context's id, or an id of one of its Models, is a column built with that id's
				// prefix, whatever it is named (proposer_team_id); a plain uuid("proposer_team_id") or a
				// column named <other>_id counts too, with any suffix (member_id_lo). An id of the context's own Model needs no handler.
				// The context's own names count while picking the longest match, so its order-item id
				// is not read as another context's item id, then drop out: they need no handler.
				const own = new Set([context, ...(models.get(context) ?? [])]);
				const held = names
					.filter((other) => {
						const camelOther = camel(other);
						const capital = `${camelOther.charAt(0).toUpperCase()}${camelOther.slice(1)}`;
						return new RegExp(
							// biome-ignore lint/plugin: this template is a regular expression source (`)?${` is an optional group before a name), not a URL.
							`postgresIdColumnCreate(?:<[^>]*>)?\\(\\s*["'\`](?:${other}|${snake(other)}|${camelOther})["'\`]\\s*,?\\s*\\)|["'\`](?:[a-z0-9_]*_)?${snake(other)}_id(?:_[a-z0-9_]+)?["'\`]|(?:\\b${camelOther}|[a-z0-9]${capital})Id(?:[A-Z][A-Za-z0-9]*)?\\s*:`,
						).test(source);
					})
					// work-order's column also reads as an order id: only the longest name counts.
					.filter(
						(other, _i, matched) =>
							!matched.some((longer) => longer.endsWith(`-${other}`)),
					)
					.filter((other) => !own.has(other) && deletedPublished.has(other));
				return held
					.filter(
						(other) =>
							!handlers.some((c) =>
								new RegExp(`["'\`]${other}\\.deleted["'\`]`).test(c.source),
							),
					)
					.map(
						(other) =>
							`${f.path}: a column holding a ${other} id needs src/contexts/${context}/adapters/inbound/${context}-${other}-deleted-handler.ts handling "${other}.deleted", so rows never point at a deleted ${other}`,
					);
			});
	},

	A17: (files) =>
		textCheck({
			files,
			fileIs: (f) =>
				f.path === "src/ui/routes.ts" ||
				(layerOf(f.path) === "adapters/inbound" &&
					!testIs(f.path) &&
					/-routes\.ts$/.test(f.path)),
			pattern: /(["'`])([^"'`\n]*\/[^"'`\n]*)\1/g,
			reason: (m) => {
				const names = [
					...(m[2] ?? "").matchAll(
						/:([A-Za-z_]\w*)|(?<!\$)\{([A-Za-z_]\w*)\}/g,
					),
				]
					.map((p) => p[1] ?? p[2] ?? "")
					// A subject, then what the value is: teamSlug, not slug.
					.filter((name) => !/^[a-z][a-z0-9]*[A-Z]/.test(name));
				return names.length > 0
					? `path parameter ${names.join(", ")} in "${m[2]}" must name its subject, then what it is (:invoiceId, :teamSlug, :lineNumber)`
					: undefined;
			},
		}),

	A18: (files) => {
		const contexts = contextsOf(files);
		// Comments aside, so a commented-out context counts as missing.
		const builder = (
			files.find((f) => f.path === "src/contexts.ts")?.source ?? ""
		).replaceAll(/\/\/.*$/gm, "");
		// The roots mount what contextsCreate returns, so a context built only for another's ACL is lost.
		const returned = /return\s*\{([^}]*)\}/.exec(builder)?.[1] ?? "";
		const unbuilt = contexts
			.filter(
				(d) =>
					!new RegExp(`\\b${camel(d)}ContextCreate\\(`).test(builder) ||
					!new RegExp(`\\b${camel(d)}Context\\b`).test(returned),
			)
			.map(
				(d) =>
					`src/contexts.ts: never builds and returns ${camel(d)}Context; build every context in contextsCreate with ${camel(d)}ContextCreate, after the contexts it reads, and return it`,
			);
		const unwrapped = files
			.filter(
				(f) =>
					useCasesBuilders.includes(f.path) || layerOf(f.path) === "interface",
			)
			.flatMap((f) =>
				contexts.flatMap((d) =>
					[
						...f.source.matchAll(
							new RegExp(
								`(?<!telemetryUseCasesTrace\\(\\s*)\\b${camel(d)}UseCasesCreate\\(`,
								"g",
							),
						),
					].map(
						() =>
							`${f.path}: wrap ${camel(d)}UseCasesCreate(...) in telemetryUseCasesTrace(...) so every Use case gets a span`,
					),
				),
			);
		return [...unbuilt, ...unwrapped];
	},

	A20: (files) =>
		textCheck({
			files,
			fileIs: (f) => contextOf(f.path) !== undefined,
			pattern: /@ts-(expect-error|ignore)\b/g,
			reason: (m) =>
				`@ts-${m[1]} is banned in src/contexts/; fix the type instead`,
		}),

	A23: (files) => {
		const models = modelsByContextFind(files);
		return [
			...architectureFileNamesCheck(files),
			...textCheck({
				files,
				fileIs: () => true,
				pattern: exportedVerbFirst,
				reason: ([, name = "", verb = "", rest = ""]) =>
					exemptIs(name)
						? undefined
						: `${name} starts with a verb; name it generic to specific, scope then subject then action: ${rest.charAt(0).toLowerCase()}${rest.slice(1)}${verb.charAt(0).toUpperCase()}${verb.slice(1)}`,
			}),
			...textCheck({
				files,
				fileIs: () => true,
				pattern: exportedUntypedFunction,
				reason: ([, constName, functionName]) => {
					const name = constName ?? functionName ?? "";
					return !exemptIs(name) && thingWords.test(name)
						? `${name} builds and returns a thing; a factory ends in Create: ${name}Create`
						: undefined;
				},
			}),
			...textCheck({
				files,
				fileIs: () => true,
				pattern: exportedPredicate,
				reason: ([, constName, functionName]) => {
					const name = constName ?? functionName ?? "";
					return !exemptIs(name) && !/[a-z0-9](?:Is|Has|Can)[A-Z0-9]/.test(name)
						? `${name} returns a boolean; a predicate names its model first, then Is, Has or Can, so it reads as English (invoiceIsPaid, invoiceHasLines, invoiceCanRefund)`
						: undefined;
				},
			}),
			...textCheck({
				files,
				fileIs: (f) => !testIs(f.path) && scopeOf(f.path) !== undefined,
				pattern: exportedFunction,
				reason: ([, constName, functionName], f) => {
					const name = constName ?? functionName ?? "";
					const scope = scopeOf(f.path) ?? "";
					// A context's export may start with one of its Models' names instead.
					const context = contextOf(f.path);
					const scopes = [
						scope,
						...(models.get(context ?? "") ?? []).map(camel),
					];
					return exemptIs(name) ||
						unscopedNames.has(name) ||
						scopes.some((s) => new RegExp(`^${s}(?:[A-Z0-9]|$)`).test(name))
						? undefined
						: `${name} is exported from ${scope}; start every exported function with its Package or context name, or one of its context's Models: ${scope}${name.charAt(0).toUpperCase()}${name.slice(1)}`;
				},
			}),
		];
	},

	// A7 keeps OpenAPI out of domain/. A Model schema is plain Zod, so `.openapi` is missing on it until
	// @hono/zod-openapi has loaded: a call on one works or throws with test order.
	A25: (files) =>
		files
			.filter((f) => layerOf(f.path) === "adapters/inbound" && !testIs(f.path))
			.flatMap((f) => {
				const names = sharedSchemaNames(f);
				if (names.length === 0) return [];
				const pattern = new RegExp(
					`\\b(${names.join("|")})\\b(?:\\s*\\.\\s*shape\\s*\\.\\s*\\w+)?\\s*\\.\\s*openapi\\(`,
					"g",
				);
				return [...f.source.matchAll(pattern)].map(
					(m) =>
						`${f.path}: ${m[1]}.openapi( is called on a schema imported from domain/, which has no .openapi until @hono/zod-openapi loads; build the API's own schema (z.object({ id: ${m[1]}.shape.id }).openapi("<Name>"))`,
				);
			}),

	// An expected outcome is part of the return type, so every caller sees it. Only adapters (adapters/outbound/,
	// Packages) throw, for the unexpected, and telemetryUseCasesTrace records what they throw. A
	// bug that cannot happen may `throw new Error(...)` directly under a one-line
	// `// unreachable: <why>`, so a request fails loudly and an Event handler's Event retries: an err would
	// complete the Event. Strings are blanked first and then comments, keeping offsets, so neither
	// hides code from the other and the word "throw" in either never counts.
	A27: (files) =>
		files
			.filter(
				(f) =>
					sharedDomainIs(f.path) ||
					(["domain", "application"].includes(layerOf(f.path) ?? "") &&
						!testIs(f.path)),
			)
			.flatMap((f) => {
				const blank = (c: string) => c.replace(/[^\n]/g, " ");
				const noStrings = f.source.replace(
					/\/\*[\s\S]*?\*\/|\/\/.*$|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/gm,
					(c) => (c.startsWith("/") ? c : blank(c)),
				);
				const code = noStrings.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, blank);
				const kind =
					layerOf(f.path) === "application" ? "Use case" : "domain/ file";
				const lines = noStrings.split("\n");
				return [
					...code.matchAll(
						/(?<!\.)\bthrow\b(?!\s*[:(])|\btry\s*\{|\bcatch\b(?!\s*:)|\bPromise\s*\.\s*reject\b/g,
					),
				].flatMap((m) => {
					const word = m[0].replace(/\s*\{$/, "").replace(/\s+/g, "");
					const line = code.slice(0, m.index).split("\n").length;
					if (
						word === "throw" &&
						/^throw\s+new\s+Error\(/.test(code.slice(m.index)) &&
						/^\s*\/\/ unreachable: \S+(\s+\S+){2,}\s*$/.test(
							lines[line - 2] ?? "",
						)
					) {
						return [];
					}
					const where = `${f.path}:${line}: ${word} in a ${kind}`;
					if (word !== "throw") {
						return [
							`${where}; move the call that throws behind a port in adapters/outbound/, which returns its failure as a Result${kind === "domain/ file" ? ", or into a shared schema when it checks a value (src/time-zone-schema.ts)" : ""}`,
						];
					}
					const instead =
						kind === "domain/ file"
							? "a model function returns err(new <Name>Error()) and names the error in its Result"
							: "return err(new <Name>Error()) and add the error to the Use case's error union";
					return [
						`${where}; ${instead}. Only a bug that cannot happen throws (never not-found, forbidden, conflict or validation): throw new Error(...) directly under a one-line "// unreachable: <why, in a few words>"`,
					];
				});
			}),

	// One Model per transaction: a transaction whose work reaches two Models' repositories
	// says which invariant needs both, in a `// invariant: <what>` comment right above the call.
	// The ports already keep a transaction inside one context.
	A28: (files) =>
		files
			.filter((f) => applicationUseCaseIs(f.path))
			.flatMap((f) => {
				const lines = f.source.split("\n");
				return [
					...f.source.matchAll(/\b\w+Transaction\s*(?:<[^()]*?>)?\s*\(/g),
				].flatMap((m) => {
					// The call's own text, to its closing bracket.
					let depth = 0;
					let end = m.index + m[0].length - 1;
					for (; end < f.source.length; end++) {
						const c = f.source[end];
						if (c === "(") depth++;
						else if (c === ")" && --depth === 0) break;
					}
					const work = f.source.slice(m.index, end);
					const repositories = new Set(
						[...work.matchAll(/\b(\w+?)Repository\b/g)]
							.map((r) => r[1] ?? "")
							.filter((name) => !/Read$|^[A-Z]/.test(name)),
					);
					if (repositories.size < 2) return [];
					// The comment lines right above the statement the call is in.
					let line = f.source.slice(0, m.index).split("\n").length - 1;
					const above: string[] = [];
					while (/^\s*\/\//.test(lines[line - 1] ?? ""))
						above.push(lines[--line] ?? "");
					return above.some((l) =>
						/^\s*\/\/ invariant: \S+(\s+\S+){2,}/.test(l),
					)
						? []
						: [
								`${f.path}:${line + 1}: one transaction writes ${[...repositories].sort().join(" and ")}; keep one Model per transaction, or say the invariant that needs both in a "// invariant: <what>" comment above it`,
							];
				});
			}),

	// A Model changes only through its model functions, so a Use case never builds one or copies
	// one with changes: no literal typed as or cast to the root, no spread of or assignment to a
	// variable named for it or loaded by a repository find, and no literal handed to its
	// repository's write. Text, not types, like A23: it reads names, so an untyped literal under
	// another name slips by. A type brand would make every adapter and test cast its rows.
	A29: (files) => {
		const modelsByContext = modelsByContextFind(files);
		return files
			.filter((f) => applicationUseCaseIs(f.path) && !f.path.includes("-test-"))
			.flatMap((f) => {
				const context = contextOf(f.path) ?? "";
				const code = f.source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, (c) =>
					c.replace(/[^\n]/g, " "),
				);
				const loaded = [
					...code.matchAll(
						/\b(?:const|let)\s+(\w+)\s*=\s*await\s+(?:\w+\s*\.\s*)*?(\w*)Repository\s*\.\s*find\w*\(/g,
					),
				].map((m) => ({ name: m[1] ?? "", repository: m[2] ?? "" }));
				// The longest name first, so a change to an invoiceLine is not also one to a line.
				const models = (modelsByContext.get(context) ?? []).toSorted(
					(a, b) => b.length - a.length,
				);
				const variables = new Set(models.map(camel));
				const problems = new Map<number, string>();
				for (const kebab of models) {
					const variable = camel(kebab);
					const pascal = variable.charAt(0).toUpperCase() + variable.slice(1);
					// A variable loaded by another Model's repository is that Model's, not this one's.
					const names = [
						variable,
						`\\w+${pascal}`,
						...loaded
							.filter(
								({ repository }) =>
									repository === variable || !variables.has(repository),
							)
							.map(({ name }) => name),
					].join("|");
					const pattern = new RegExp(
						[
							`:\\s*${pascal}\\s*=\\s*\\{`,
							`\\b(?:as|satisfies)\\s+${pascal}\\b`,
							`\\.\\.\\.\\s*(?:[\\w.]*\\.)?(?:${names})\\b(?!\\s*[(.])`,
							`\\b(?:${names})\\.\\w+\\s*=(?![=>])`,
							`\\b${variable}Repository\\s*\\.\\s*(?:insert|update|save|upsert)\\s*\\(\\s*\\{`,
						].join("|"),
						"g",
					);
					for (const m of code.matchAll(pattern)) {
						if (problems.has(m.index)) continue;
						const line = code.slice(0, m.index).split("\n").length;
						problems.set(
							m.index,
							`${f.path}:${line}: ${m[0].trim()} makes or changes a ${pascal} in a Use case; do it only through a model function in domain/${kebab}.ts that returns Result, so its invariants hold`,
						);
					}
				}
				return [...problems.values()];
			});
	},

	// A32: the flags are declared once. `featureFlagsDefine` is called only in src/flags.ts, so one
	// file holds every flag's key, fallback and type. Tests are exempt (they may define a throwaway
	// set). Text, not types: a call through an alias slips by.
	A32: (files) =>
		textCheck({
			files,
			fileIs: (f) => f.path !== "src/flags.ts" && !testIs(f.path),
			pattern: /\bfeatureFlagsDefine\s*[(<]/g,
			reason: () =>
				"featureFlagsDefine is called only in src/flags.ts; add the flag there and import flagDefs",
		}),

	// A33: a flag's vendor key is written once, in src/flags.ts. Everywhere else code names the flag
	// by its camelCase name (handle.get("heroCopy")), so renaming a key in the flag service is a
	// one-line change. Reads the `key: "<string>"` entries of src/flags.ts and fails any other
	// non-test file that writes one of them as a string literal.
	A33: (files) => {
		const flagsFile = files.find((f) => f.path === "src/flags.ts");
		const keys = [
			...(flagsFile?.source ?? "").matchAll(/\bkey:\s*(["'`])([^"'`]+)\1/g),
		].map((m) => m[2] ?? "");
		return files
			.filter(
				(f) =>
					f.path !== "src/flags.ts" &&
					!testIs(f.path) &&
					!f.path.includes("-test-"),
			)
			.flatMap((f) =>
				keys
					.filter((key) =>
						[`"${key}"`, `'${key}'`, `\`${key}\``].some((literal) =>
							f.source.includes(literal),
						),
					)
					.map(
						(key) =>
							`${f.path}: writes the flag key "${key}" as a string literal; read the flag by its name from src/flags.ts (handle.get("<name>")) and keep the key there`,
					),
			);
	},

	// A35: entry.client opens the browser's feature flags from the page's own HTML (`document`),
	// never from `window.__reactRouterContext`: React Router builds that state during hydration, so
	// it is empty when entry.client runs and the flags silently fall back (the T10 bug).
	A35: (files) =>
		textCheck({
			files,
			fileIs: (f) => f.path === "src/ui/entry.client.tsx",
			pattern: /__reactRouterContext/g,
			reason: () =>
				"entry.client reads __reactRouterContext, which is empty before hydration; read the page's config script with featureFlagsBrowserStart({ page: document })",
		}),

	// A36: a vendor's name is written only in the wiring files. Everywhere else in src/ (code, strings,
	// comments, env keys) a vendor swap must not change a caller, so server.ts, connections.ts and the UI
	// ask a src/*-open.ts file for neutral handles and settings. Case-insensitive, so `launchDarkly`,
	// `flipt` and `OPENPANEL_CLIENT_ID` all count. src/env.d.ts is generated from .env.schema, which names
	// the variables; tests are exempt.
	A36: (files) =>
		textCheck({
			files,
			fileIs: (f) =>
				!testIs(f.path) && !openFileIs(f.path) && f.path !== "src/env.d.ts",
			pattern: /\w*(?:openpanel|sentry|launch-?darkly|flipt)\w*/gi,
			reason: (m, f) =>
				vendorNameIs(m[0])
					? `${f.source.slice(0, m.index).split("\n").length}: ${m[0]} names a vendor; only the src/*-open.ts files do, so move it there and hand callers a neutral handle or setting (docs/agents/vendor-settings.md)`
					: undefined,
		}),

	// A37: nothing slow or outside Postgres inside a transaction: it holds a connection and its locks,
	// and the 5 s cap is the only other guard. A Use case calls analytics, the cache, live updates, a
	// read repository (another connection, blind to the transaction's writes) or an outside service
	// after the transaction returns, or hands the work to an Event the transaction publishes. Only the
	// clock's `now` is read on the outer ports. Nor does it nest a transaction, `fetch`, or fan the
	// callback's own ports out with `Promise.all`: they share one connection.
	A37: (files) =>
		files
			.filter((f) => applicationUseCaseIs(f.path) && !f.path.includes("-test-"))
			.flatMap((f) => {
				const ast = parseAst(f.source, { lang: "ts" });
				return transactionCallsFind(ast).map(({ at, why }) => {
					const line = f.source.slice(0, at).split("\n").length;
					return `${f.path}:${line}: ${why} a transaction; call it after the transaction returns, or use the transaction's own ports (a Model's repository, or publish an Event)`;
				});
			}),

	// A function that changes its input leaves every caller guessing what it changed, and an error
	// shows only the state after it. Return a new value instead of editing the one passed in. A
	// change that must happen (a Node server's setters, an OpenTelemetry attribute object) says why
	// in a one-line `// mutates: <why, 3+ words>` right above it. Tests are exempt.
	A30: (files) =>
		files
			.filter(
				(f) =>
					!testIs(f.path) &&
					!testingIs(f.path) &&
					!f.path.endsWith(".d.ts") &&
					!/(^|\/)test\//.test(f.path) &&
					!/^\/\*\*\s*\n \* Generated by /.test(f.source),
			)
			.flatMap((f) => {
				const lines = f.source.split("\n");
				const ast = parseAst(f.source, {
					lang: f.path.endsWith("x") ? "tsx" : "ts",
				});
				return mutationsFind(ast).flatMap(({ at, what }) => {
					const line = f.source.slice(0, at).split("\n").length;
					if (
						/^\s*\/\/ mutates: \S+(\s+\S+){2,}\s*$/.test(lines[line - 2] ?? "")
					) {
						return [];
					}
					return [
						`${f.path}:${line}: ${what}; return a new value instead, or say why under a one-line "// mutates: <why, 3+ words>"`,
					];
				});
			}),
};
