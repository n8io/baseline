// Checks that a release landed: the Template's `app@<version>` and `v<major>` tags exist on origin, and
// every Package's current version is on npmjs with a provenance attestation. The registry can lag a few
// minutes behind a publish, so a missing version is retried before it counts as missing.
// Usage: node scripts/release-verify.ts [--retries <n>] [--wait <seconds>]
// Exit code 0: everything is there, 1: something is missing.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { argsParse } from "../apps/app/scripts/args.ts";
import { retryUntil } from "../apps/app/scripts/retry-until.ts";

export type ReleaseVerifyPackage = { name: string; version: string };

export const releaseVerifyTagsMissing = ({
	lsRemote,
	version,
}: {
	lsRemote: string;
	version: string;
}): string[] => {
	const tags = new Set(
		lsRemote
			.split("\n")
			.map((line) => line.split("\t")[1]?.replace(/^refs\/tags\//, ""))
			.filter((tag): tag is string => tag !== undefined),
	);
	return [`app@${version}`, `v${semver.major(version)}`].filter(
		(tag) => !tags.has(tag),
	);
};

// What the registry says about one version: absent, published, or published with provenance.
export const releaseVerifyEntryRead = (
	entry: unknown,
): "absent" | "provenance" | "unattested" => {
	if (entry === undefined || entry === null) return "absent";
	const published: { dist?: { attestations?: { provenance?: unknown } } } =
		entry;
	return published.dist?.attestations?.provenance ? "provenance" : "unattested";
};

export const releaseVerifyPackagesRead = (
	root: string,
): ReleaseVerifyPackage[] =>
	readdirSync(join(root, "packages")).flatMap((directory) => {
		try {
			const manifest: { name: string; private?: boolean; version: string } =
				JSON.parse(
					readFileSync(
						join(root, "packages", directory, "package.json"),
						"utf8",
					),
				);
			return manifest.private
				? []
				: [{ name: manifest.name, version: manifest.version }];
		} catch {
			return [];
		}
	});

// The first retry waits a quarter of `wait` seconds, each later one twice the one before, up to `wait`
// (with jitter), for `retries` retries.
export const releaseVerifyPackageCheck = async ({
	entryFetch,
	retries,
	wait,
	...pkg
}: ReleaseVerifyPackage & {
	entryFetch: (pkg: ReleaseVerifyPackage) => Promise<unknown>;
	retries: number;
	wait: number;
}): Promise<string | undefined> => {
	let state: ReturnType<typeof releaseVerifyEntryRead> = "absent";
	const result = await retryUntil({
		attempt: async () => {
			state = releaseVerifyEntryRead(await entryFetch(pkg));
			return state === "provenance"
				? { done: true, value: undefined }
				: { done: false };
		},
		attemptsMax: retries + 1,
		baseMs: (wait * 1000) / 4,
		maxMs: wait * 1000,
		timeoutMs: 60 * 60_000,
	});
	if (result.ok) return undefined;

	return `${pkg.name}@${pkg.version}: ${state === "absent" ? "not on npmjs" : "on npmjs without a provenance attestation"}`;
};

// Reads the command line. Undefined when argsParse has already said why it stopped: --help, or an
// argument it refuses.
export const releaseVerifyArgsRead = (
	args: string[],
): { retries: number; wait: number } | undefined => {
	const parsed = argsParse({
		args,
		options: {
			retries: { default: "5", type: "string" },
			wait: { default: "60", type: "string" },
		},
		usage:
			"Usage: pnpm release:verify [--retries <n>] [--wait <seconds>]\n\n  --retries <n>      retries for a version npmjs does not serve yet (default 5)\n  --wait <seconds>   seconds between retries (default 60)",
	});
	return parsed === undefined
		? undefined
		: {
				retries: Number(parsed.values.retries),
				wait: Number(parsed.values.wait),
			};
};

const values = import.meta.main
	? releaseVerifyArgsRead(process.argv.slice(2))
	: undefined;

if (values !== undefined) {
	const root = process.cwd();
	const app: { version: string } = JSON.parse(
		readFileSync(join(root, "apps/app/package.json"), "utf8"),
	);
	const problems: string[] = releaseVerifyTagsMissing({
		lsRemote: execFileSync(
			"git",
			["ls-remote", "--tags", "origin", "refs/tags/app@*", "refs/tags/v*"],
			{ encoding: "utf8" },
		),
		version: app.version,
	}).map((tag) => `tag ${tag} is not on origin`);
	const results = await Promise.all(
		releaseVerifyPackagesRead(root).map((pkg) =>
			releaseVerifyPackageCheck({
				...pkg,
				entryFetch: async ({ name, version }) => {
					const response = await fetch(
						new URL(`${name}/${version}`, "https://registry.npmjs.org/"),
					);
					return response.ok ? response.json() : undefined;
				},
				retries: values.retries,
				wait: values.wait,
			}),
		),
	);
	problems.push(...results.filter((r): r is string => r !== undefined));
	for (const problem of problems) console.error(problem);
	console.log(
		problems.length === 0 ? "release verified" : `${problems.length} missing`,
	);
	process.exitCode = problems.length === 0 ? 0 : 1;
}
