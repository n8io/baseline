import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";

// A Package's public API names no vendor (docs/adr/0005-vendor-escape-hatch.md), so a Project can
// change vendor without changing callers. This test reads what `src/index.ts` of the Packages in
// `packagesChecked` exports, on every subpath of the Package, and fails when an exported signature
// names a type imported from the vendor's module (`pg`, `pg-boss`, `redis`, `@sentry/*`, `@launchdarkly/*`,
// `@openfeature/*`, `@flipt-io/*`, `@openpanel/*`, `pino`, `drizzle-orm`, `jose`, `openid-client`), or from a schema library
// (`zod`, `valibot`, `arktype`, `@hono/zod-openapi`): a Package takes and returns a Standard Schema
// (`StandardSchemaV1` from `@standard-schema/spec`), never one library's schema type. It also fails when an index exports a `*VendorOptions` type: the `vendor`
// option's type stays inside the Package, and a Project writes the object inline in its `*-open.ts`
// or `connections.ts`.

const packagesChecked = [
	"analytics",
	"authn",
	"authn-client",
	"authn-server",
	"cache",
	"error-tracking",
	"feature-flags",
	"feature-flags-browser",
	"feature-flags-server",
	"http",
	"id",
	"live",
	"logger",
	"postgres",
	"queue",
	"redis",
] as const;
const vendorModule =
	/^(?:pg|pg-boss|redis|pino|jose|openid-client|drizzle-orm(?:\/.+)?|@redis\/.+|@sentry\/.+|@launchdarkly\/.+|@openfeature\/.+|@flipt-io\/.+|@openpanel\/.+|zod|valibot|@valibot\/.+|arktype|@hono\/zod-openapi)$/;

// Exports that still name a vendor, each with the reason and the change that removes it. The test
// fails on a new one, and on an entry that no longer names a vendor, so the list only shrinks.
const knownLeaks: Readonly<Record<string, string>> = {};

// Documented exceptions (docs/agents/packages.md#vendors): the export is the vendor's own type on
// purpose. The test fails on an entry that stops naming a vendor, so the list stays honest.
const documentedExceptions: Readonly<Record<string, string>> = {
	"http:HttpErrorResponses":
		"http is built on @hono/zod-openapi (hono-openapi, the Standard Schema route builder, is still in development), so an OpenAPI response carries a Zod schema",
	"http:httpRouterCreate":
		"returns the OpenAPIHono router that @hono/zod-openapi's createRoute registers Zod routes on",
	"postgres:PostgresDatabase":
		"the Drizzle query builder is the API a Project writes queries with; drizzle needs pg.Pool underneath",
	"postgres:PostgresExecutor":
		"takes the Drizzle database or transaction a Project already holds, and runs a Drizzle SQL value",
	"postgres:PostgresKeysetOptions":
		"names the Drizzle column a Project sorts by, and returns Drizzle SQL for its query",
	"postgres:PostgresKeysetSort": "names the Drizzle column a Project sorts by",
};

const blank = (text: string) => text.replace(/[^\n]/g, " ");

// Comments and strings blanked, offsets kept.
const codeOf = (source: string) =>
	source.replace(
		/\/\*[\s\S]*?\*\/|\/\/.*$|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/gm,
		blank,
	);

// The names a file imports from a vendor module, read before strings are blanked.
const vendorNamesOf = (source: string): string[] =>
	[...source.matchAll(/^import\s+([^;]+?)\s+from\s+"([^"]+)";/gms)]
		.filter((m) => vendorModule.test(m[2] ?? ""))
		.flatMap((m) =>
			(m[1] ?? "")
				.replace(/\btype\s+/g, "")
				.replace(/[{}*]/g, ",")
				.split(",")
				.map(
					(part) =>
						part
							.trim()
							.split(/\s+as\s+/)
							.pop() ?? "",
				)
				.filter(Boolean),
		);

// The exported names of an index: `export { type A, b } from "./x.ts"`, with the file each is from.
const indexExportsOf = (source: string): { file: string; name: string }[] =>
	[
		...source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*"([^"]+)"/g),
	].flatMap((m) =>
		(m[1] ?? "")
			.split(",")
			.map((part) =>
				part
					.trim()
					.replace(/^type\s+/, "")
					.split(/\s+as\s+/)
					.pop(),
			)
			.filter((name): name is string => Boolean(name))
			.map((name) => ({ file: m[2] ?? "", name })),
	);

// Each subpath entry of a Package: `src/index.ts`, `src/<subpath>/index.ts`, a vendor's own entry (`src/flipt.ts`, `src/launch-darkly.ts`, `src/openpanel.ts`, `src/sentry.ts`), and so on, read from
// the `exports` map. An entry that only re-exports another entry's names is read too, and resolves
// each name against the entry's own directory.
const entriesOf = (pkg: string): string[] => {
	const packageJson = JSON.parse(
		readFileSync(path.join(repoRoot, "packages", pkg, "package.json"), "utf8"),
	) as { exports: Record<string, string> };
	return Object.values(packageJson.exports).filter(
		(file) =>
			file.endsWith("index.ts") ||
			/\/(?:adapter|flipt|launch-darkly|openpanel|sentry)\.ts$/.test(file),
	);
};

// The signature of one exported declaration: a type in full, a const or function up to its body.
const signatureOf = (source: string, name: string): string | null => {
	const code = codeOf(source);
	const found = new RegExp(
		`^export\\s+(?:async\\s+)?(type|const|function|interface)\\s+${name}\\b`,
		"m",
	).exec(code);
	if (!found) {
		return null;
	}
	const rest = code.slice(found.index);
	if (found[1] === "type" || found[1] === "interface") {
		const end = rest.search(/\n(?=\S)/);
		return end === -1 ? rest : rest.slice(0, end);
	}
	const end = rest.search(/=>|\)\s*(?::[^{=]*)?\{/);
	return end === -1 ? rest : rest.slice(0, end);
};

// What a signature names from the vendor: the vendor's imports, directly or through a type of the
// same file that is not exported (the `vendor` option's type is the one allowed, see above).
const leaksOf = (source: string, name: string): string[] => {
	const signature = signatureOf(source, name);
	if (signature === null) {
		return [];
	}
	const vendorNames = vendorNamesOf(source);
	const word = (n: string) => new RegExp(`\\b${n}\\b`);
	return vendorNames.filter((n) => word(n).test(signature));
};

const exportsLeaking = (): { key: string; names: string[] }[] =>
	packagesChecked.flatMap((pkg) =>
		entriesOf(pkg).flatMap((entry) => {
			const entryPath = path.join(repoRoot, "packages", pkg, entry);
			return indexExportsOf(readFileSync(entryPath, "utf8")).flatMap(
				({ file, name }) => {
					const source = readFileSync(
						path.join(path.dirname(entryPath), file),
						"utf8",
					);
					const names = leaksOf(source, name);
					return names.length > 0 ? [{ key: `${pkg}:${name}`, names }] : [];
				},
			);
		}),
	);

describe("vendor-neutral public types", () => {
	it("finds a vendor name in an exported signature", () => {
		const source = [
			'import pg from "pg";',
			'import { type RedisClientType, createClient } from "redis";',
			'import { type JWTPayload, jwtVerify } from "jose";',
			'import { type Configuration, discovery } from "openid-client";',
			"export type A = pg.Pool & AsyncDisposable;",
			"export type B = RedisClientType;",
			"export type C = { close(): Promise<void> };",
			"export const d = (p: pg.Pool): number => 1;",
			'// export type E = pg.Pool; "RedisClientType"',
			"export type F = { claims: JWTPayload };",
			"export type G = { config: Configuration };",
			'import { z } from "zod";',
			"export const h = (): z.ZodType<string> =>\n\tz.string();",
			"export type I = StandardSchemaV1<string>;",
		].join("\n");
		expect(leaksOf(source, "A")).toEqual(["pg"]);
		expect(leaksOf(source, "B")).toEqual(["RedisClientType"]);
		expect(leaksOf(source, "C")).toEqual([]);
		expect(leaksOf(source, "d")).toEqual(["pg"]);
		expect(leaksOf(source, "E")).toEqual([]);
		expect(leaksOf(source, "F")).toEqual(["JWTPayload"]);
		expect(leaksOf(source, "G")).toEqual(["Configuration"]);
		// A schema library's type is a leak, in a return type too; a Standard Schema is not.
		expect(leaksOf(source, "h")).toEqual(["z"]);
		expect(leaksOf(source, "I")).toEqual([]);
	});

	it("reads an `export type { }` list as well", () => {
		expect(indexExportsOf('export type { A, B } from "./x.ts";')).toEqual([
			{ file: "./x.ts", name: "A" },
			{ file: "./x.ts", name: "B" },
		]);
	});

	it("reads the names a Package index exports", () => {
		expect(
			indexExportsOf(
				'export {\n\ttype A,\n\tb as c,\n} from "./x.ts";\nexport { d } from "./y.ts";',
			),
		).toEqual([
			{ file: "./x.ts", name: "A" },
			{ file: "./x.ts", name: "c" },
			{ file: "./y.ts", name: "d" },
		]);
	});

	it("exports no signature that names a vendor's type, beyond the known leaks", () => {
		const found = exportsLeaking().map(({ key }) => key);
		const allowed = { ...knownLeaks, ...documentedExceptions };
		expect(found.filter((key) => !(key in allowed))).toEqual([]);
		// A leak that was fixed leaves the list.
		expect(Object.keys(allowed).filter((key) => !found.includes(key))).toEqual(
			[],
		);
	});

	it("keeps each vendor option's type out of the Package index", () => {
		const exported = packagesChecked.flatMap((pkg) =>
			entriesOf(pkg).flatMap((entry) =>
				indexExportsOf(
					readFileSync(path.join(repoRoot, "packages", pkg, entry), "utf8"),
				)
					.filter(({ name }) => name.endsWith("VendorOptions"))
					.map(({ name }) => `${pkg}:${name}`),
			),
		);
		expect(exported).toEqual([]);
	});

	it("names no vendor in the symbols a Package root exports", () => {
		const vendorName = /openpanel|sentry|launchdarkly|flipt/i;
		const named = packagesChecked.flatMap((pkg) => {
			const packageJson = JSON.parse(
				readFileSync(
					path.join(repoRoot, "packages", pkg, "package.json"),
					"utf8",
				),
			) as { exports: Record<string, string> };
			const root = packageJson.exports["."];
			if (root === undefined) {
				return [];
			}
			return indexExportsOf(
				readFileSync(path.join(repoRoot, "packages", pkg, root), "utf8"),
			)
				.filter(({ name }) => vendorName.test(name))
				.map(({ name }) => `${pkg}:${name}`);
		});
		expect(named).toEqual([]);
	});
});
