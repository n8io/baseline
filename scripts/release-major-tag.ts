// Points `v<major>` at the newest `app@<major>.x.y` tag, so Projects on `app-ci.yml@v<major>` get the
// release. `release:publish` runs it last, after `changeset publish` and the npm wait: changesets/action
// pushes the release tags (`app@<version>`) only once this has finished, so `v<major>` is on origin before
// anything can see the new `app@` tag. The new `app@` tag exists only locally by then, so the one fetch
// here names `v<major>` alone and takes no other tag. It writes to stderr only: changesets/action reads
// "New tag:" lines from stdout.
// Usage: PUSH_URL=<repo url; the caller sets GIT_CONFIG_* for auth> node scripts/release-major-tag.ts
// The push goes to PUSH_URL, or to origin when it is not set.
import { execFileSync } from "node:child_process";
import semver from "semver";

type ReleaseMajorTagInput = { cwd: string; remote: string };

const gitRun = (cwd: string, args: string[]): string => {
	const out = execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
	}).trim();
	if (out !== "") console.error(out);

	return out;
};

export const releaseMajorTag = ({
	cwd,
	remote,
}: ReleaseMajorTagInput): void => {
	const tag = gitRun(cwd, ["tag", "--list", "app@*", "--sort=-version:refname"])
		.split("\n")
		.find((line) => line !== "");
	if (tag === undefined) return;

	const major = `v${semver.major(tag.slice("app@".length))}`;
	// app@0.x (the untagged app's first tag) is not a release.
	if (major === "v0") return;

	const ref = `refs/tags/${major}`;
	const next = gitRun(cwd, ["rev-parse", `${tag}^{commit}`]);
	// Only this tag is fetched, with no `--tags`: a plain `fetch --tags` would also take origin's tags,
	// and the local `app@` tag that `changeset publish` just made is not on origin yet.
	let old = "";
	if (gitRun(cwd, ["ls-remote", "--tags", "origin", ref]) !== "") {
		gitRun(cwd, ["fetch", "--no-tags", "origin", `+${ref}:${ref}`]);
		old = gitRun(cwd, ["rev-parse", `${ref}^{commit}`]);
	}

	if (old === "") {
		gitRun(cwd, ["tag", "-f", major, next]);
		gitRun(cwd, ["push", remote, ref]);

		return;
	}
	if (old === next) return;

	// Only move forward: a v<major> already ahead of (or beside) the newest app@<major> tag stays put.
	try {
		gitRun(cwd, ["merge-base", "--is-ancestor", old, next]);
	} catch {
		console.error(`${major} is not behind ${tag}, leaving it`);

		return;
	}
	gitRun(cwd, ["tag", "-f", major, next]);
	// The lease fails the push if someone moved the tag since the fetch above.
	gitRun(cwd, ["push", `--force-with-lease=${ref}:${old}`, remote, ref]);
};

if (import.meta.main) {
	releaseMajorTag({
		cwd: process.cwd(),
		remote: process.env["PUSH_URL"] || "origin",
	});
}
