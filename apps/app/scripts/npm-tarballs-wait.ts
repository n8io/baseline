// Shared by app-create, template-upgrade and render-and-test. Native TS, no dependencies.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { retryUntil } from "./retry-until.ts";

// Waits until npm serves the tarball of every @n8io/baseline-* package the project's lockfile
// resolved. On a release day the newest is seconds old: npm lists a version before its tarball
// answers, and the install fails with ERR_PNPM_TARBALL_HTTP_STATUS 404 (run 43596056438, 30 s to
// 2.5 min after the publish). pnpm asks only twice, at once, on a 404 whatever fetchRetries says;
// fetchRetries covers 5xx and network errors, so any answer but 404 is left to the install. Five
// minutes of 404 is a registry delay, reported before a CI job's 10 minute limit.
export const npmTarballsWait = async ({
	directory,
	intervalMs,
	log,
	registry,
	timeoutMs,
}: {
	directory: string;
	intervalMs?: number | null;
	log?: ((line: string) => void) | null;
	registry?: string | null;
	timeoutMs?: number | null;
}): Promise<void> => {
	const interval = intervalMs ?? 5_000;
	const timeout = timeoutMs ?? 5 * 60_000;
	const lockfile = readFileSync(join(directory, "pnpm-lock.yaml"), "utf8");
	// A registry may sit under a path (a proxy), so it ends in one slash and the tarball path is relative.
	const registryUrl = new URL(registry ?? "https://registry.npmjs.org");
	registryUrl.pathname = registryUrl.pathname.replace(/\/*$/, "/");
	const urls = [
		...lockfile.matchAll(/^ {2}'?@n8io\/(baseline-[^@']+)@([^:'(]+)'?:$/gm),
	].map(
		([, name, version]) =>
			new URL(`@n8io/${name}/-/${name}-${version}.tgz`, registryUrl).href,
	);
	const started = performance.now();
	for (const url of new Set(urls)) {
		// One deadline for all the tarballs: each gets what the earlier ones left.
		const result = await retryUntil({
			attempt: async ({ signal }) => {
				const stop = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
				const status = await fetch(url, { method: "HEAD", signal: stop }).then(
					(res) => res.status,
					() => undefined,
				);
				// An answer cut off by the deadline is no answer: it is not "served".
				if (signal.aborted) return { done: false };
				return status === 404 ? { done: false } : { done: true, value: status };
			},
			baseMs: interval,
			maxMs: interval * 6,
			onWait: () => (log ?? console.log)(`waiting for npm to serve ${url}`),
			timeoutMs: Math.max(0, timeout - (performance.now() - started)),
		});
		if (!result.ok) {
			throw new Error(
				`npm still answers 404 after ${timeout / 60_000} min for ${url}. This is a registry delay after a fresh publish, not a broken Project. Try again in a few minutes.`,
			);
		}
	}
};
