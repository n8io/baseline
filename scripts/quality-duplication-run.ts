import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { qualityDuplicationNone } from "./quality-duplication-none.ts";

export type QualityClone = { lines: number; one: string; other: string };

export type QualityDuplication = {
	clones: QualityClone[];
	duplicatedLines: number;
	percentage: number;
};

type JscpdReport = {
	duplicates: {
		firstFile: { end: number; name: string; start: number };
		secondFile: { name: string };
	}[];
	statistics: { total: { duplicatedLines: number; percentage: number } };
};

const ignored = [
	"**/node_modules/**",
	"**/dist/**",
	"**/build/**",
	"**/.astro/**",
	"**/generated/**",
].join(",");

// jscpd over one scope's TypeScript (it names files relative to the scope). Generated code and dependencies are the only exclusions.
export const qualityDuplicationRun = async ({
	root,
	scope,
}: {
	root: string;
	scope: string;
}): Promise<QualityDuplication> => {
	const out = await mkdtemp(join(tmpdir(), "quality-jscpd-"));
	try {
		await promisify(execFile)(
			"pnpm",
			[
				"exec",
				"jscpd",
				scope,
				"--format",
				"typescript,tsx",
				"--ignore",
				ignored,
				"--reporters",
				"json",
				"--output",
				out,
			],
			{ cwd: root, maxBuffer: 256 * 1024 * 1024 },
		);
		const [file] = await readdir(out);
		if (file === undefined) return qualityDuplicationNone;
		const report = JSON.parse(
			await readFile(join(out, file), "utf8"),
		) as JscpdReport;
		return {
			clones: report.duplicates.map((d) => ({
				lines: d.firstFile.end - d.firstFile.start + 1,
				one: `${scope}/${d.firstFile.name}`,
				other: `${scope}/${d.secondFile.name}`,
			})),
			duplicatedLines: report.statistics.total.duplicatedLines,
			percentage: report.statistics.total.percentage,
		};
	} finally {
		await rm(out, { force: true, recursive: true });
	}
};
