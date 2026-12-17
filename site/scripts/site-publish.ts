// Puts a built site into a checkout of the gh-pages branch: `<release>/` (for example `v28/`), `latest/`
// when this is the newest major, `versions.json` (every `v<major>` folder, newest first), `.nojekyll`
// and a root `index.html` that redirects to `latest/`. With --push it then commits and pushes the branch
// to PUSH_URL (authenticated by the caller's `GIT_CONFIG_*` auth header), or to origin when that is not set.
// Usage: pnpm --filter site exec node scripts/site-publish.ts --release v28 --built <dir> --latest <dir> --target <gh-pages checkout> [--push]
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { argsParse } from "../../apps/app/scripts/args.ts";
import { siteRedirectPageCreate } from "./site-redirect-page.ts";
import { siteVersionsCreate } from "./site-versions.ts";

const usage = `Usage: pnpm --filter site exec node scripts/site-publish.ts --release <v28> --built <dir> --latest <dir> --target <dir> [--push]`;

const parsed = argsParse({
	options: {
		built: { type: "string" },
		latest: { type: "string" },
		push: { type: "boolean" },
		release: { type: "string" },
		target: { type: "string" },
	},
	usage,
});
const { built, latest, push, release, target } = parsed?.values ?? {};

const folderReplace = (from: string, to: string): void => {
	rmSync(to, { force: true, recursive: true });
	mkdirSync(path.dirname(to), { recursive: true });
	cpSync(from, to, { recursive: true });
};

const gitRun = (args: string[]): void => {
	execFileSync("git", args, { cwd: target, stdio: "inherit" });
};

if (parsed !== undefined) {
	if (!(built && latest && release && target) || !/^v\d+$/.test(release)) {
		process.stderr.write(
			`site-publish: --release v<major>, --built, --latest and --target are required\n\n${usage}\n`,
		);
		process.exitCode = 1;
	} else {
		const existing = readdirSync(target, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
		const versions = siteVersionsCreate({ existing, release });
		folderReplace(built, path.join(target, release));
		// An older major republished (a patch release on a frozen line) never takes `latest/` back.
		if (versions.latest === release)
			folderReplace(latest, path.join(target, "latest"));
		writeFileSync(
			path.join(target, "versions.json"),
			`${JSON.stringify(versions, null, "\t")}\n`,
		);
		writeFileSync(path.join(target, ".nojekyll"), "");
		writeFileSync(
			path.join(target, "index.html"),
			siteRedirectPageCreate("latest/"),
		);
		if (push) {
			gitRun(["add", "--all"]);
			const dirty = execFileSync("git", ["status", "--porcelain"], {
				cwd: target,
				encoding: "utf8",
			});
			if (dirty.trim() === "") {
				process.stdout.write("site-publish: nothing changed\n");
			} else {
				gitRun([
					"-c",
					"user.name=github-actions[bot]",
					"-c",
					"user.email=41898282+github-actions[bot]@users.noreply.github.com",
					"commit",
					"--message",
					`Publish the site for ${release}`,
				]);
				gitRun(["push", process.env["PUSH_URL"] || "origin", "HEAD:gh-pages"]);
			}
		}
	}
}
