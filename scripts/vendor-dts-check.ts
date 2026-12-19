// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reads every Package's built `dist/*.d.ts` (what a Project's compiler sees, inferred types included) and fails when
// a file that is not a vendor's own entry imports a vendor or schema-library module, beyond the documented ones.
// Needs `pnpm build` first. Usage: node scripts/vendor-dts-check.ts   Exit code 0: none new, 1: a new one or a stale entry.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { vendorDtsProblems } from "./vendor-dts-problems.ts";
import { vendorDtsRead } from "./vendor-dts-read.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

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
