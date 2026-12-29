import { existsSync, readFileSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
type Settings = {
	hooks: {
		PostToolUse: { hooks: { command: string }[]; matcher: string }[];
		PreToolUse: {
			hooks: { command: string; onFailure?: string }[];
			matcher: string;
		}[];
		Stop: { hooks: { command: string }[] }[];
		UserPromptExpansion: { hooks: { command: string }[]; matcher: string }[];
	};
	permissions: { deny: string[] };
	sandbox: {
		allowUnsandboxedCommands: boolean;
		enabled: boolean;
		failIfUnavailable: boolean;
		filesystem: { denyRead: string[]; denyWrite: string[] };
		network: { allowedDomains: string[] };
	};
};

const settingsRead = (path: string): Settings =>
	JSON.parse(readFileSync(join(root, path), "utf8"));

const settings = settingsRead(".claude/settings.json");

// Claude Code deny patterns: `Tool(spec)`. Read and Edit specs are globs over project paths;
// Bash specs are command prefixes where `*` matches anything.
const denies = (deny: string[], tool: string, subject: string): boolean =>
	deny.some((rule) => {
		const spec = new RegExp(`^${tool}\\((.*)\\)$`).exec(rule)?.[1];
		if (spec === undefined) return false;
		return tool === "Bash"
			? new RegExp(
					`^${spec.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}`,
				).test(subject)
			: matchesGlob(subject, spec);
	});

const required = [
	"Read(**/.env)",
	"Read(**/.env.local)",
	"Read(**/.env.*.local)",
	"Read(**/*.pem)",
	"Read(**/*.key)",
	"Edit(**/dist/**)",
	"Edit(**/build/**)",
	"Bash(git push -f*)",
	"Bash(git push --force*)",
	"Edit(apps/app/clients/sdk/openapi.json)",
	"Edit(apps/app/clients/sdk/sdk.ts)",
	"Edit(pnpm-lock.yaml)",
	"Edit(**/migrations/**/snapshot.json)",
	"Bash(git push origin main*)",
	"Bash(gh pr merge --admin*)",
];

const guarded = [
	".claude/settings.json",
	"apps/app/.claude/settings.json",
	"scripts/agent-hook-stop.ts",
	"apps/app/scripts/agent-hook-format.ts",
	"apps/app/scripts/tests-weakened-check.ts",
	"apps/app/scripts/pr-size-run.ts",
	".github/workflows/ci.yml",
	"apps/app/.github/workflows/ci.yml",
];

const commandsDenied = [
	"git push origin HEAD:main",
	"git push origin HEAD:refs/heads/main --no-verify",
	"git push origin +HEAD:topic",
	"git push --force origin topic",
	"gh api -X PUT repos/n8io/baseline/pulls/1/merge",
	"gh run rerun 123",
	"gh pr merge --admin 5",
];

const commandsAllowed = [
	"git push origin claude/topic",
	"git push -u origin claude/topic",
	"gh api repos/n8io/baseline/pulls/1",
	"gh run view 123",
];

describe("agent settings", () => {
	it("keeps the deny list", () => {
		for (const rule of required) {
			expect(settings.permissions.deny).toContain(rule);
		}
	});

	it("gives the Template the same deny rules, bar the repo-only paths", () => {
		const template = settingsRead("apps/app/.claude/settings.json");
		for (const rule of settings.permissions.deny) {
			if (!rule.includes("apps/app/")) {
				expect(template.permissions.deny).toContain(rule);
			}
		}
	});

	it.each(
		[".claude/settings.json", "apps/app/.claude/settings.json"].flatMap(
			(file) => guarded.map((path) => [file, path] as const),
		),
	)("%s blocks Edit of %s", (file, path) => {
		const { deny } = settingsRead(file).permissions;
		expect(denies(deny, "Edit", path)).toBe(true);
		expect(
			settingsRead(file).sandbox.filesystem.denyWrite.some((glob) =>
				matchesGlob(path, glob),
			),
		).toBe(true);
	});

	// Claude Code checks file paths only against Read and Edit rules; a Write(path) rule never matches.
	// https://code.claude.com/docs/en/permissions#writepath-globpath-and-greppath-rules-dont-match
	it.each([".claude/settings.json", "apps/app/.claude/settings.json"])(
		"%s writes file rules only as Read or Edit, the tools Claude Code matches paths for",
		(file) => {
			expect(
				settingsRead(file).permissions.deny.filter((rule) =>
					/^(Write|NotebookEdit|MultiEdit|Glob|Grep)\(/.test(rule),
				),
			).toEqual([]);
		},
	);

	it("still lets agents edit source and tests", () => {
		for (const path of [
			"scripts/pre-pr.ts",
			"apps/app/src/main.ts",
			"test/agent-settings.test.ts",
		]) {
			expect(denies(settings.permissions.deny, "Edit", path)).toBe(false);
		}
	});

	it.each(commandsDenied)("denies the command %s", (command) => {
		expect(denies(settings.permissions.deny, "Bash", command)).toBe(true);
	});

	it.each(commandsAllowed)("allows the command %s", (command) => {
		expect(denies(settings.permissions.deny, "Bash", command)).toBe(false);
	});

	it("keeps secrets unreadable in the sandbox", () => {
		const { denyRead } = settings.sandbox.filesystem;
		for (const path of [
			"apps/app/.env.local",
			".env.production.local",
			"~/.ssh",
			"~/.config/gh",
			"~/.npmrc",
		]) {
			expect(denyRead.some((glob) => matchesGlob(path, glob))).toBe(true);
		}
		expect(denyRead.some((glob) => matchesGlob(".env.schema", glob))).toBe(
			false,
		);
	});

	it("never denies reading the committed env files", () => {
		for (const allowed of [".env.schema", ".env.example", ".env.test"]) {
			expect(settings.permissions.deny.join("\n")).not.toContain(
				`Read(**/${allowed}`,
			);
		}
	});

	it("runs the format hook after edits and the stop hook, from scripts that exist", () => {
		expect(settings.hooks.PostToolUse[0]?.matcher).toBe("Edit|Write|MultiEdit");
		const commands = [
			...settings.hooks.PostToolUse,
			...settings.hooks.Stop,
		].flatMap((entry) => entry.hooks.map((hook) => hook.command));
		expect(commands).toHaveLength(2);
		for (const command of commands) {
			const script = /scripts\/(agent-hook-[a-z-]+\.ts)/.exec(command)?.[1];
			expect(script).toBeDefined();
			expect(existsSync(join(root, "scripts", script ?? ""))).toBe(true);
		}
		expect(commands.join("\n")).toContain("agent-hook-format.ts");
		expect(commands.join("\n")).toContain("agent-hook-stop.ts");
	});

	it("gates git push on a /security-review of HEAD, recorded when the skill loads", () => {
		const scriptOf = (
			entries: { hooks: { command: string }[]; matcher: string }[],
			matcher: string,
		) =>
			entries
				.filter((entry) => entry.matcher === matcher)
				.flatMap((entry) => entry.hooks.map((hook) => hook.command));
		const { PreToolUse, UserPromptExpansion } = settings.hooks;
		expect(scriptOf(PreToolUse, "Bash").join("\n")).toContain(
			"agent-hook-push.ts",
		);
		expect(
			PreToolUse.find((entry) => entry.matcher === "Bash")?.hooks[0]?.onFailure,
		).toBe("block");
		expect(scriptOf(PreToolUse, "Skill").join("\n")).toContain(
			"agent-hook-review-record.ts",
		);
		expect(
			scriptOf(
				UserPromptExpansion,
				"simplify|code-review|security-review",
			).join("\n"),
		).toContain("agent-hook-review-record.ts");
		for (const script of [
			"agent-hook-push.ts",
			"agent-hook-review-record.ts",
		]) {
			expect(existsSync(join(root, "scripts", script))).toBe(true);
		}
		expect(
			denies(
				settings.permissions.deny,
				"Edit",
				".git/claude-review-security-review",
			),
		).toBe(true);
		expect(
			denies(
				settings.permissions.deny,
				"Bash",
				"echo x > .git/claude-review-security-review",
			),
		).toBe(true);
	});

	it("keeps the sandbox on, with no escape hatch and a wildcard-free host list", () => {
		const { sandbox } = settings;
		expect(sandbox.enabled).toBe(true);
		expect(sandbox.failIfUnavailable).toBe(true);
		expect(sandbox.allowUnsandboxedCommands).toBe(false);
		expect(sandbox.network.allowedDomains).toContain("registry.npmjs.org");
		expect(sandbox.network.allowedDomains.join("\n")).not.toContain("*");
	});

	it("documents every sandbox host in docs/agents/security.md", () => {
		const doc = readFileSync(join(root, "docs/agents/security.md"), "utf8");
		for (const host of settings.sandbox.network.allowedDomains) {
			expect(doc).toContain(`\`${host}\``);
		}
	});
});
