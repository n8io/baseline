// Maintainer script: the Claude Code `PreToolUse` hook for Bash that gates `gh pr create` (see
// docs/agents/agent-hooks.md). A pull request opens only with `--title` and `--body-file`, and only when
// `pnpm pre-pr` passes on that file: the same body checks CI runs. Otherwise it prints what to fix on stderr and
// exits 2, which blocks the command and tells the agent in the same turn.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { agentHookInputRead } from "../apps/app/scripts/agent-hook-input-read.ts";

const create = /(^|[\s;&|(`'"/])gh\s+pr\s+create(\s|$|["'`;&|)])/;
const flag = (command: string, name: string): string | undefined =>
	new RegExp(`--${name}(?:=|\\s+)(?:"([^"]*)"|'([^']*)'|(\\S+))`)
		.exec(command)
		?.slice(1)
		.find((value) => value !== undefined);

export const agentHookPrCreate = (root: string, command: string): string => {
	if (!create.test(command)) return "";
	const title = flag(command, "title");
	const bodyFile = flag(command, "body-file");
	if (title === undefined || bodyFile === undefined) {
		return [
			"gh pr create blocked: pass --title and --body-file so the body can be checked first.",
			"Start the body with `pnpm pr-body-draft --title <title> > body.md`, fill each TODO, then `gh pr create --title <title> --body-file body.md`.",
		].join("\n");
	}
	const result = spawnSync(
		"node",
		[
			resolve(root, "scripts/pre-pr.ts"),
			"--title",
			title,
			"--body-file",
			resolve(bodyFile),
		],
		{ cwd: root, encoding: "utf8" },
	);
	return result.status === 0
		? ""
		: [
				"gh pr create blocked: the body fails checks CI would run.",
				result.stdout
					.split("\n")
					.filter((line) => line.startsWith("fail:"))
					.join("\n"),
				"Fix the body file, run `pnpm pre-pr --title <title> --body-file <file>` until it passes, then open the pull request.",
			].join("\n");
};

if (import.meta.main) {
	const { command } = agentHookInputRead();
	const message = agentHookPrCreate(
		resolve(import.meta.dirname, ".."),
		command ?? "",
	);
	if (message !== "") {
		console.error(message);
		process.exit(2);
	}
}
