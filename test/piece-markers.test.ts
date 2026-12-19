import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";

// Every `piece-start:` block is code a reader has to skip past, so the Template keeps few of them:
// a piece prefers whole files, and the count has a budget. Raise a limit only on purpose.
// 97: deploy/kubernetes.yaml holds the Worker as one queue block; foo-stale-archive.ts clears the
// cache after commit, one more block; connections.ts adds the cache's shutdown step, one more.
// 100: the cache and live Event handlers add use-case, handler list and publish blocks (#829).
// 101: env.ts refuses a CACHE_URL without TLS, one more block (#884).
// 102: env-memory.test.ts tests that refusal, one more block (#884).
// 104: server.ts picks the rate limit store on Redis, an import and a call (#892).
// 108: browser analytics: the root loader and layout, and server.ts's CSP origin and load context (#927).
// 111: the Flipt service in compose.yaml, and server.ts's /flags route and CSP script source (#936).
// 112: the mcp piece's one block in server.ts mounts /mcp.
const markersMax = 112;
const markersPerFileMax = 6;
// It opens every piece, one block each.
const markersPerFileAllowed: Record<string, number> = {
	"apps/app/src/connections.ts": 13,
	"apps/app/src/server.ts": 14,
};

// The marker line that scripts/pieces-markers.ts deletes from; Markdown only describes markers.
const markerCounts = (): [path: string, count: number][] =>
	execFileSync(
		"git",
		[
			"grep",
			"-cE",
			"^[[:space:]]*(//|#) piece-start: ",
			"--",
			"apps/app",
			":!*.md",
		],
		{ cwd: repoRoot, encoding: "utf8" },
	)
		.trim()
		.split("\n")
		.map((line) => {
			const at = line.lastIndexOf(":");
			return [line.slice(0, at), Number(line.slice(at + 1))];
		});

describe("piece markers in the Template", () => {
	it(`stay at ${markersMax} or fewer`, () => {
		const total = markerCounts().reduce((sum, [, count]) => sum + count, 0);
		expect(total).toBeLessThanOrEqual(markersMax);
	});

	it(`stay at ${markersPerFileMax} or fewer per file`, () => {
		const over = markerCounts().filter(
			([path, count]) =>
				count > (markersPerFileAllowed[path] ?? markersPerFileMax),
		);
		expect(over).toEqual([]);
	});
});
