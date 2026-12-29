import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { qualityDuplicationNone } from "./quality-duplication-none.ts";

export type QualityDuplication = { duplicatedLines: number };

type JscpdReport = {
	statistics: { total: { duplicatedLines: number } };
};

const ignored = [
	"**/node_modules/**",
	"**/dist/**",
	"**/build/**",
	"**/.astro/**",
	"**/generated/**",
].join(",");

// jscpd over one scope's TypeScript. Generated code and dependencies are the only exclusions.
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
		const report: JscpdReport = JSON.parse(
			await readFile(join(out, file), "utf8"),
		);
		return { duplicatedLines: report.statistics.total.duplicatedLines };
	} finally {
		await rm(out, { force: true, recursive: true });
	}
};
