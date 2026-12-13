import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { npmTarballsWait } from "../apps/app/scripts/npm-tarballs-wait.ts";
import {
	releaseLatest,
	templateFetch,
} from "../apps/app/scripts/template-render-release.ts";
import type { TemplateAnswers } from "../apps/app/scripts/template-render-types.ts";
import { answersWrite } from "./answers-write.ts";
import { appRender } from "./app-render.ts";
import { baselinePackagesPinnedIn } from "./baseline-packages-pinned-in.ts";
import { directoryStart } from "./directory-start.ts";
import { gitCommitAll } from "./git-commit-all.ts";
import { npmVersionsWait } from "./npm-versions-wait.ts";
import { piecesRemovalOrder } from "./pieces-removal-order.ts";
import { pnpmInheritRun } from "./pnpm-inherit-run.ts";
import { releaseWarningRead } from "./release-warning-read.ts";

export const projectRender = async (
	answers: TemplateAnswers,
	without: string[],
): Promise<string> => {
	const directory = resolve(directoryStart(), answers.name);
	if (existsSync(directory)) throw new Error(`${directory} already exists`);
	const release = releaseLatest();
	const warning = releaseWarningRead(release);
	if (warning !== null) console.log(warning);
	console.log(`Rendering app@${release} into ${directory}`);
	try {
		const files = templateFetch(release);
		await appRender({ directory, files, answers });
		answersWrite({
			directory,
			answers: { ...answers, release },
		});
		await npmVersionsWait({
			packages: baselinePackagesPinnedIn(directory),
		});
		// The template's lockfile drops our own packages, so this install adds them, resolved first
		// so their tarballs can be awaited.
		pnpmInheritRun(directory, [
			"install",
			"--lockfile-only",
			"--no-frozen-lockfile",
		]);
		await npmTarballsWait({ directory });
		pnpmInheritRun(directory, ["install", "--no-frozen-lockfile"]);
		gitCommitAll(directory, `🎉 Create ${answers.name} from app@${release}`);
		// One at a time, each its own commit: piece-remove wants a clean tree, runs the Project's check
		// and undoes itself when it fails.
		for (const piece of piecesRemovalOrder(without)) {
			pnpmInheritRun(directory, ["piece-remove", piece]);
			gitCommitAll(directory, `➖ Remove ${piece}`);
		}
	} catch (error) {
		console.error(
			`app-create: stopped before creating the repository; ${directory} holds the partial render`,
		);
		throw error;
	}
	return directory;
};
