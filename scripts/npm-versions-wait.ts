// Waits for npm to serve the @n8io/baseline-* versions a rendered Project pins.
import { setTimeout } from "node:timers/promises";
import type { PackageVersion } from "./baseline-packages-pinned.ts";

// npm serves a fresh release minutes after it publishes. Polls each version until the registry
// answers, with one status line, and fails after `timeoutMs`.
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
	const interval = intervalMs ?? 15_000;
	const timeout = timeoutMs ?? 15 * 60_000;
	const deadline = Date.now() + timeout;
	// A registry may sit under a path (a proxy), so it ends in one slash and each package path is relative.
	const registryUrl = new URL(registry ?? "https://registry.npmjs.org");
	registryUrl.pathname = registryUrl.pathname.replace(/\/*$/, "/");
	let missing = packages;
	let waiting = false;
	for (;;) {
		const served = await Promise.all(
			missing.map(async ({ name, version }) => {
				try {
					const response = await fetch(
						new URL(`${name}/${version}`, registryUrl),
					);
					await response.body?.cancel();
					return response.ok;
				} catch {
					return false;
				}
			}),
		);
		missing = missing.filter((_, index) => !served[index]);
		if (missing.length === 0) return;
		const names = missing.map((p) => `${p.name}@${p.version}`).join(", ");
		if (Date.now() + interval > deadline) {
			throw new Error(
				`npm still does not serve ${names} after ${timeout / 60_000} min`,
			);
		}
		if (!waiting) {
			(log ?? console.log)(
				`Waiting for npm to serve ${names}: a fresh release takes a few minutes. Checking every ${interval / 1000} s for up to ${timeout / 60_000} min.`,
			);
			waiting = true;
		}
		await setTimeout(interval);
	}
};
