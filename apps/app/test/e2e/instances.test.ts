import { describe, expect, it } from "vitest";
import { uiServerStart } from "../../scripts/ui-server.ts";

// Several rendered app instances run at once, one per worktree, and share nothing: each has its own
// ports and its own memory adapters. Two here, booted together: a third would share the CPUs and prove
// nothing more.
describe("app instances", () => {
	it("run at once on their own ports and stop one by one", async () => {
		const servers = await Promise.all([uiServerStart(), uiServerStart()]);
		const stopped: AsyncDisposable[] = [];
		try {
			const urls = servers.map(({ url }) => url);
			expect(new Set(urls).size).toBe(2);
			const statuses = await Promise.all(
				urls.map((url) =>
					fetch(new URL("/auth/sign-in", url).href).then((res) => res.status),
				),
			);
			expect(statuses).toEqual([200, 200]);
			const [first, ...rest] = servers;
			await first?.[Symbol.asyncDispose]();
			stopped.push(...(first ? [first] : []));
			const [stoppedStatus, ...restStatuses] = await Promise.all(
				[first, ...rest].map((server) =>
					fetch(new URL("/auth/sign-in", server?.url).href).then(
						(res) => res.status,
						() => "down",
					),
				),
			);
			expect(stoppedStatus).toBe("down");
			expect(restStatuses).toEqual([200]);
		} finally {
			await Promise.all(
				servers
					.filter((server) => !stopped.includes(server))
					.map((server) => server[Symbol.asyncDispose]()),
			);
		}
	});
});
