// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reads every Package's built `dist/*.d.ts` (what a Project's compiler sees, inferred types included) and fails when
// a file that is not a vendor's own entry imports a vendor or schema-library module, beyond the documented ones.
// Needs `pnpm build` first. Usage: node scripts/vendor-dts-check.ts   Exit code 0: none new, 1: a new one or a stale entry.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { vendorModule } from "./vendor-modules.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

// A vendor's own entry (`flipt`, `launch-darkly`, `sentry`, `openpanel`) and an adapter entry may name the vendor.
const isVendorEntry = (file: string): boolean =>
	/(?:adapter|flipt|launch-darkly|openpanel|sentry)/.test(file);

// `package:module`, each with why the index names it: the `vendor` option's type, inlined by the build and not
// exported by name (docs/adr/0005-vendor-escape-hatch.md), or the Package is the vendor's own wrapper.
export const vendorDtsAllowed: Readonly<Record<string, string>> = {
	"http:@hono/zod-openapi":
		"the router and an OpenAPI response carry a Zod schema (docs/agents/packages.md#vendors)",
	"postgres:drizzle-orm":
		"the Drizzle query builder is the API a Project writes queries with",
	"postgres:drizzle-orm/pg-core":
		"the Drizzle query builder is the API a Project writes queries with",
	"postgres:pg": "drizzle needs pg.Pool underneath; the `vendor` option's type",
	"queue:pg-boss": "the `vendor` option's type, not exported by name",
	"redis:redis": "the `vendor` option's type, not exported by name",
};

const specifierPattern = /(?:from|import\()\s*["']([^"']+)["']/g;

export const vendorDtsRead = (
	files: { name: string; source: string }[],
	pkg: string,
): string[] =>
	files
		.filter(({ name }) => !isVendorEntry(name))
		.flatMap(({ source }) =>
			[...source.matchAll(specifierPattern)].map(([, module = ""]) => module),
		)
		.filter((module) => vendorModule.test(module))
		.map((module) => `${pkg}:${module}`);

export const vendorDtsProblems = (found: string[]): string[] => {
	const unique = [...new Set(found)];
	return [
		...unique
			.filter((key) => !(key in vendorDtsAllowed))
			.map((key) => `${key} is named in a built type outside a vendor entry`),
		...Object.keys(vendorDtsAllowed)
			.filter((key) => !unique.includes(key))
			.map((key) => `${key} is allowed but no longer named; remove it`),
	];
};

const packageFiles = (pkg: string) => {
	const dist = join(root, "packages", pkg, "dist");
	return readdirSync(dist)
		.filter((name) => name.endsWith(".d.ts"))
		.map((name) => ({ name, source: readFileSync(join(dist, name), "utf8") }));
};

if (import.meta.main) {
	const problems = vendorDtsProblems(
		readdirSync(join(root, "packages")).flatMap((pkg) =>
			vendorDtsRead(packageFiles(pkg), pkg),
		),
	);
	for (const problem of problems) console.log(`fail: ${problem}`);
	console.log(`${problems.length} vendor names in built Package types`);
	process.exitCode = problems.length > 0 ? 1 : 0;
}
