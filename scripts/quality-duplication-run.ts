import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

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

// Counts duplicated lines with jscpd over one scope's TypeScript. Generated code and dependencies are the only exclusions.
export const qualityDuplicationRun = async ({
	root,
	scope,
}: {
	root: string;
	scope: string;
}): Promise<number> => {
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
		if (file === undefined) return 0;
		const report: JscpdReport = JSON.parse(
			await readFile(join(out, file), "utf8"),
		);
		return report.statistics.total.duplicatedLines;
	} finally {
		await rm(out, { force: true, recursive: true });
	}
};
