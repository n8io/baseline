// Waits for npm to serve the @n8io/baseline-* versions a rendered Project pins.
import { retryUntil } from "../apps/app/scripts/retry-until.ts";
import type { PackageVersion } from "./baseline-packages-pinned.ts";

// A version counts as served when its own document answers and the packument lists it: pnpm resolves
// from the packument, which can lag the version document.
const versionServed = async ({
	name,
	registryUrl,
	version,
}: PackageVersion & { registryUrl: URL }): Promise<boolean> => {
	try {
		const document = await fetch(new URL(`${name}/${version}`, registryUrl));
		await document.body?.cancel();
		if (!document.ok) return false;
		const packument = await fetch(new URL(name, registryUrl), {
			headers: { accept: "application/vnd.npm.install-v1+json" },
		});
		if (!packument.ok) {
			await packument.body?.cancel();
			return false;
		}
		const body: unknown = await packument.json();
		return (
			typeof body === "object" &&
			body !== null &&
			"versions" in body &&
			typeof body.versions === "object" &&
			body.versions !== null &&
			version in body.versions
		);
	} catch {
		return false;
	}
};

// npm serves a fresh release minutes after it publishes. Polls each version until the registry
// serves it, with one status line, and fails after `timeoutMs`. `intervalMs` is the first wait: each
// later one doubles, with jitter, up to six times that.
export const npmVersionsWait = async ({
	intervalMs,
	log,
	packages,
	registry,
	timeoutMs,
}: {
	intervalMs?: number | null;
	log?: ((line: string) => void) | null;
	packages: PackageVersion[];
	registry?: string | null;
	timeoutMs?: number | null;
}): Promise<void> => {
	const interval = intervalMs ?? 5_000;
	const timeout = timeoutMs ?? 15 * 60_000;
	// A registry may sit under a path (a proxy), so it ends in one slash and each package path is relative.
	const registryUrl = new URL(registry ?? "https://registry.npmjs.org");
	registryUrl.pathname = registryUrl.pathname.replace(/\/*$/, "/");
	let missing = packages;
	let waiting = false;
	const names = () => missing.map((p) => `${p.name}@${p.version}`).join(", ");
	const result = await retryUntil({
		attempt: async () => {
			const served = await Promise.all(
				missing.map((pkg) => versionServed({ ...pkg, registryUrl })),
			);
			missing = missing.filter((_, index) => !served[index]);
			return missing.length === 0
				? { done: true, value: true }
				: { done: false };
		},
		baseMs: interval,
		maxMs: interval * 6,
		onWait: () => {
			if (waiting) return;
			(log ?? console.log)(
				`Waiting for npm to serve ${names()}: a fresh release takes a few minutes. Checking again after ${interval / 1000} s, then less often, for up to ${timeout / 60_000} min.`,
			);
			waiting = true;
		},
		timeoutMs: timeout,
	});
	if (!result.ok) {
		throw new Error(
			`npm still does not serve ${names()} after ${timeout / 60_000} min`,
		);
	}
};
