import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { qualityScope } from "./quality-scope.ts";

// One lint pass with scripts/quality-biome/quality.json: the repo's own rules plus a warning per type cast
// (`as`, not `as const`) and one per function over the cognitive-complexity limit. Biome exits 1 when the
// repo has lint errors; the report is still on stdout, so a failed run is read the same way.
export type QualityDiagnostic = {
	category: string;
	message: string;
	path: string;
	scope: string;
};

type BiomeReport = {
	diagnostics: {
		category: string;
		location?: { path?: string };
		message: string;
		severity: string;
	}[];
};

export const qualityBiomeRun = async (
	root: string,
): Promise<QualityDiagnostic[]> => {
	const run = promisify(execFile)(
		"pnpm",
		[
			"exec",
			"biome",
			"lint",
			"--config-path=scripts/quality-biome/quality.json",
			"--reporter=json",
			"--max-diagnostics=none",
			".",
		],
		{ cwd: root, maxBuffer: 256 * 1024 * 1024 },
	);
	const { stdout } = await run.catch((error: { stdout?: string }) => ({
		stdout: error.stdout ?? "",
	}));
	const report = JSON.parse(stdout.slice(stdout.indexOf("{"))) as BiomeReport;
	return report.diagnostics
		.filter((d) => d.severity === "warning")
		.map((d) => ({
			category: d.category,
			message: d.message,
			path: d.location?.path ?? "",
			scope: qualityScope(d.location?.path ?? ""),
		}));
};
