// Fails when a public Package is not on npmjs yet. A new Package needs a first publish and a trusted
// publisher that only a person can set up, so the Version packages PR must not merge until they exist:
// otherwise `release:publish` answers 404 for it and the `app@` and `v<major>` tags are never pushed.
// Usage: node scripts/release-npm-first-publish-check.ts
// Exit code 0: every public Package exists on npmjs, 1: some are missing.
import { releaseVerifyPackagesRead } from "./release-verify.ts";

export const releaseNpmFirstPublishCheckMissing = async ({
	exists,
	names,
}: {
	exists: (name: string) => Promise<boolean>;
	names: string[];
}): Promise<string[]> => {
	const found = await Promise.all(names.map(exists));
	return names.filter((_, index) => !found[index]);
};

export const releaseNpmFirstPublishCheckMessage = (missing: string[]): string =>
	`${missing.join(", ")} not on npmjs yet. A person must publish each once and add its trusted publisher before this release merges: see "Package not on npm yet" in docs/agents/release.md.`;

if (import.meta.main) {
	const missing = await releaseNpmFirstPublishCheckMissing({
		exists: async (name) =>
			(
				await fetch(new URL(name, "https://registry.npmjs.org/"), {
					method: "HEAD",
				})
			).ok,
		names: releaseVerifyPackagesRead(process.cwd()).map(({ name }) => name),
	});
	if (missing.length > 0)
		console.error(releaseNpmFirstPublishCheckMessage(missing));
	process.exitCode = missing.length === 0 ? 0 : 1;
}
