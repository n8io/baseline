// pnpm template-upgrade [--to <version>] [--merge-only]: renders the Project's Template release and the new one
// with the saved answers, stores both as commits and cherry-picks the difference without
// committing: a 3-way merge that leaves standard conflict markers and exits 1 on a conflict.
// The code lives in template-upgrade-*.ts modules, one per concern; this file is the CLI.
import { argsParse } from "./args.ts";
import { npmTarballsWait } from "./npm-tarballs-wait.ts";
import { processRun } from "./process-run.ts";
import { releaseLatest, templateFetchOwn } from "./template-render-release.ts";
import { templateFinish } from "./template-render-tree.ts";
import { templateUpgradeRun } from "./template-upgrade-run.ts";

const usage = `Usage: pnpm template-upgrade [--to <version>] [--merge-only]

Renders the Project's Template release and the new one, and merges the difference into the working
tree without committing. Exits 1 on a conflict.

  --to <version>  the release to upgrade to (default: the latest)
  --merge-only    merge and resolve the lockfile, but install, format, check and test nothing
  -h, --help      this help`;

const main = async () => {
	const parsed = argsParse({
		options: { "merge-only": { type: "boolean" }, to: { type: "string" } },
		usage,
	});
	if (parsed === undefined) return;
	const { values } = parsed;
	const appDirectory = process.cwd();
	process.exitCode = await templateUpgradeRun({
		appDirectory,
		mergeOnly: values["merge-only"] ?? null,
		to: values.to ?? releaseLatest(),
		tools: {
			fetch: (version) => templateFetchOwn(version),
			finish: (directory) => templateFinish(directory, appDirectory),
		},
		pnpm: (args) => {
			processRun({
				command: "pnpm",
				args,
				options: { cwd: appDirectory, inherit: true },
			});
		},
		tarballsWait: () => npmTarballsWait({ directory: appDirectory }),
	});
};

if (import.meta.main) await main();
