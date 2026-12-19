// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Fetches every external https URL in the tracked Markdown files and fails on one that is gone (404, 410, DNS or
// connection failure). A 401, 403, 429 or 5xx is a site refusing a bot or having a bad day, not a dead page, so it
// is listed but does not fail. Needs the network, so it runs nightly, not per pull request.
// Usage: node scripts/docs-urls-check.ts   Exit code 0: none gone, 1: some gone.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { docsUrlsRead } from "./docs-urls-read.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const concurrency = 8;
const timeoutMs = 15_000;
const gone = new Set([404, 410]);

type Probe = { status: number | "network"; url: string };

const probeOnce = async (url: string): Promise<Probe> => {
	try {
		const response = await fetch(url, {
			headers: { "user-agent": "baseline-docs-urls-check" },
			method: "GET",
			redirect: "follow",
			signal: AbortSignal.timeout(timeoutMs),
		});
		await response.body?.cancel();
		return { status: response.status, url };
	} catch {
		return { status: "network", url };
	}
};

// A network failure gets one more try; a status is final.
const probe = async (url: string): Promise<Probe> => {
	const first = await probeOnce(url);
	return first.status === "network" ? probeOnce(url) : first;
};

const urlsList = (): string[] => [
	...new Set(
		execFileSync("git", ["ls-files", "*.md"], { cwd: root, encoding: "utf8" })
			.split("\n")
			.filter((file) => file !== "" && !/(^|\/)CHANGELOG\.md$/.test(file))
			.flatMap((file) => docsUrlsRead(readFileSync(join(root, file), "utf8"))),
	),
];

const probesRun = async (urls: string[]): Promise<Probe[]> => {
	const probes: Probe[] = [];
	const queue = [...urls];
	await Promise.all(
		Array.from({ length: concurrency }, async () => {
			for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
				probes.push(await probe(url));
			}
		}),
	);
	return probes;
};

if (import.meta.main) {
	const urls = urlsList();
	if (urls.length === 0) throw new Error("found no URLs to check");
	const probes = await probesRun(urls);
	const failed = probes.filter(
		({ status }) => status === "network" || gone.has(status),
	);
	const refused = probes.filter(
		({ status }) => status !== "network" && status >= 400 && !gone.has(status),
	);
	for (const { status, url } of refused) console.log(`warn: ${status} ${url}`);
	for (const { status, url } of failed) console.log(`fail: ${status} ${url}`);
	console.log(`${probes.length} URLs checked, ${failed.length} gone`);
	process.exitCode = failed.length > 0 ? 1 : 0;
}
