import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { releaseMajorTag } from "../scripts/release-major-tag.ts";

const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

// A bare origin and a clone with commits c1..c3. `pushed` maps a tag to the commit it sits on, and is
// on origin; `local` maps the tags that only the clone has, like the `app@` tag `changeset publish` made.
const setup = ({
	local = {},
	pushed = {},
}: {
	local?: Record<string, string>;
	pushed?: Record<string, string>;
}) => {
	const dir = mkdtempSync(join(tmpdir(), "release-major-tag-"));
	const origin = join(dir, "origin.git");
	const work = join(dir, "work");
	mkdirSync(work);
	git(dir, "init", "-q", "--bare", origin);
	git(work, "init", "-q", "-b", "main");
	git(work, "config", "user.email", "t@example.com");
	git(work, "config", "user.name", "t");
	git(work, "remote", "add", "origin", origin);
	const shas: Record<string, string> = {};
	for (const label of ["c1", "c2", "c3"]) {
		writeFileSync(join(work, label), label);
		git(work, "add", ".");
		git(work, "commit", "-q", "-m", label);
		shas[label] = git(work, "rev-parse", "HEAD");
	}
	for (const [tag, label] of Object.entries(pushed)) {
		git(work, "tag", tag, shas[label] ?? "");
	}
	git(work, "push", "-q", "origin", "main", "--tags");
	for (const [tag, label] of Object.entries(local)) {
		git(work, "tag", tag, shas[label] ?? "");
	}

	return { origin, shas, work };
};

const run = (work: string, origin: string) =>
	releaseMajorTag({ cwd: work, remote: origin });

describe("releaseMajorTag", () => {
	it("creates v1 on origin before the app@ tag is there, and keeps the local app@ tag", () => {
		const { origin, shas, work } = setup({ local: { "app@1.0.0": "c2" } });
		run(work, origin);
		expect(git(origin, "rev-parse", "refs/tags/v1^{commit}")).toBe(shas["c2"]);
		expect(git(origin, "tag", "--list", "app@*")).toBe("");
		expect(git(work, "rev-parse", "refs/tags/app@1.0.0^{commit}")).toBe(
			shas["c2"],
		);
	});

	it("moves v1 forward to the new local app@1 tag, leaving it local", () => {
		const { origin, shas, work } = setup({
			local: { "app@1.1.0": "c3" },
			pushed: { "app@1.0.0": "c1", v1: "c1" },
		});
		run(work, origin);
		expect(git(origin, "rev-parse", "refs/tags/v1^{commit}")).toBe(shas["c3"]);
		expect(git(work, "tag", "--list", "app@1.1.0")).toBe("app@1.1.0");
		expect(git(origin, "tag", "--list", "app@1.1.0")).toBe("");
	});

	it("moves v1 forward when only origin has it and the clone has an older one", () => {
		const { origin, shas, work } = setup({
			local: { "app@1.1.0": "c3" },
			pushed: { "app@1.0.0": "c1", v1: "c2" },
		});
		git(work, "tag", "-f", "v1", shas["c1"] ?? "");
		run(work, origin);
		expect(git(origin, "rev-parse", "refs/tags/v1^{commit}")).toBe(shas["c3"]);
	});

	it("leaves v1 alone when it is already ahead of the newest app@1 tag", () => {
		const { origin, shas, work } = setup({
			pushed: { "app@1.0.0": "c1", v1: "c3" },
		});
		run(work, origin);
		expect(git(origin, "rev-parse", "refs/tags/v1^{commit}")).toBe(shas["c3"]);
	});

	it("leaves v1 alone when it already points at the newest app@1 tag", () => {
		const { origin, shas, work } = setup({
			pushed: { "app@1.0.0": "c2", v1: "c2" },
		});
		run(work, origin);
		expect(git(origin, "rev-parse", "refs/tags/v1^{commit}")).toBe(shas["c2"]);
	});

	it("moves only the newest tag's major and leaves a lower major alone", () => {
		const { origin, shas, work } = setup({
			local: { "app@2.0.0": "c3" },
			pushed: { "app@1.4.0": "c2", v1: "c2" },
		});
		run(work, origin);
		expect(git(origin, "rev-parse", "refs/tags/v2^{commit}")).toBe(shas["c3"]);
		expect(git(origin, "rev-parse", "refs/tags/v1^{commit}")).toBe(shas["c2"]);
	});

	it("skips app@0 tags", () => {
		const { origin, work } = setup({ local: { "app@0.9.0": "c3" } });
		run(work, origin);
		expect(git(origin, "tag", "--list", "v*")).toBe("");
	});

	it("does nothing without an app@ tag", () => {
		const { origin, work } = setup({});
		run(work, origin);
		expect(git(origin, "tag", "--list")).toBe("");
	});
});
