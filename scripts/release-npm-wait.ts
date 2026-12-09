// Waits until npm serves every public Package at its current version. `release:publish` runs it right
// after `changeset publish`, so changesets/action pushes the release tags only once Projects can install
// what the tags name. It writes to stderr only: changesets/action reads "New tag:" lines from stdout.
// Usage: node scripts/release-npm-wait.ts
import { npmVersionsWait } from "./npm-versions-wait.ts";
import { releaseVerifyPackagesRead } from "./release-verify.ts";

export const releaseNpmWait = async (root: string): Promise<void> =>
	npmVersionsWait({
		log: (line) => console.error(line),
		packages: releaseVerifyPackagesRead(root),
	});

if (import.meta.main) await releaseNpmWait(process.cwd());
