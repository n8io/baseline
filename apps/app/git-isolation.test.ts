import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Reads and runs no file of the app
// A developer's global git config (commit.gpgsign with a signer that fails) must not reach a test's
// temp repo: each signed commit spawns gpg, which times out or fails under load (#1152).
describe("test git config", () => {
	it("commits in a temp repo while the home config signs with a failing program", () => {
		const home = mkdtempSync(join(tmpdir(), "git-isolation-home-"));
		writeFileSync(
			join(home, ".gitconfig"),
			"[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = false\n",
		);
		const repo = join(home, "repo");
		mkdirSync(repo);
		const git = (...args: string[]): string =>
			execFileSync(
				"git",
				["-c", "user.name=t", "-c", "user.email=t@t", ...args],
				{
					cwd: repo,
					encoding: "utf8",
					env: {
						...process.env,
						HOME: home,
						XDG_CONFIG_HOME: join(home, ".config"),
					},
					stdio: "pipe",
				},
			);
		git("init", "--quiet");
		git("commit", "--quiet", "--allow-empty", "-m", "unsigned");
		expect(git("rev-list", "--count", "HEAD").trim()).toBe("1");
	});
});
