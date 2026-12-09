import { readdirSync, readFileSync, statSync } from "node:fs";

type AgentDoc = { path: string; text: string };

// A file AGENTS.md names as `@<path>.md` outside code. Claude Code loads it with AGENTS.md. In a
// sentence the path takes the punctuation after it (`@CONTEXT.md.` names no file), so the one
// form allowed is the import alone on its line.
const agentDocsImports = (agentsText: string): string[] => {
	const prose = agentsText
		.replace(/^```[\s\S]*?^```/gm, "")
		.replace(/`[^`\n]*`/g, "");
	return [
		...new Set(
			[...prose.matchAll(/(?<![\w/])@([\w./-]*\w\.md)\b/g)].map(
				([, path = ""]) => path,
			),
		),
	];
};

// AGENTS.md loads on every task, so it stays small and links the rest. Each file it imports, or
// that it or a doc in docs/agents/ links to, must exist, and each docs/agents/ file must be
// linked from AGENTS.md. `docs` holds AGENTS.md and every docs/agents/ file.
export const agentDocsViolations = ({
	agentsMaxBytes,
	docs,
	exists,
}: {
	agentsMaxBytes: number;
	docs: AgentDoc[];
	exists: (path: string) => boolean;
}): string[] => {
	const problems: string[] = [];
	const agents = docs.find((d) => d.path === "AGENTS.md");
	if (agents) {
		if (new TextEncoder().encode(agents.text).length > agentsMaxBytes)
			problems.push(
				`AGENTS.md: keep it to ${agentsMaxBytes} bytes; move task-specific rules to docs/agents/`,
			);
		const lines = agents.text.split("\n").map((line) => line.trim());
		for (const path of agentDocsImports(agents.text)) {
			if (!lines.includes(`@${path}`))
				problems.push(
					`AGENTS.md: put @${path} alone on its line, or it is not imported`,
				);
			if (!exists(new URL(path, "file:///").pathname.slice(1)))
				problems.push(`AGENTS.md: imports ${path}, which does not exist`);
		}
	}
	for (const { path, text } of docs) {
		const dir = path.includes("/")
			? path.slice(0, path.lastIndexOf("/") + 1)
			: "";
		for (const [, target = ""] of text.matchAll(
			/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g,
		)) {
			if (/^[a-z]+:/.test(target)) continue;
			const base = new URL("file:///");
			base.pathname = dir;
			const resolved = new URL(target, base).pathname.slice(1);
			if (!exists(resolved))
				problems.push(`${path}: links ${target}, which does not exist`);
		}
	}
	for (const { path } of docs.filter((d) => d.path.startsWith("docs/agents/")))
		if (!agents?.text.includes(`](${path})`))
			problems.push(`AGENTS.md: link ${path} under ## Read when`);
	return problems;
};

// pnpm's own commands a doc may name beside the scripts. A binary is run as `pnpm exec <bin>`.
const pnpmBuiltins = new Set(
	[
		"add approve-builds audit ci config create dedupe dlx exec fetch i import init install link",
		"list ls outdated pack patch prune publish rebuild remove rm self-update store uninstall",
		"run unlink up update why",
	]
		.join(" ")
		.split(" "),
);

// The text inside a doc's code: fenced blocks and inline code spans.
const agentDocCode = (text: string): string[] => {
	const fence = /^[ \t]*(```|~~~)[^\n]*\n([\s\S]*?)^[ \t]*\1/gm;
	// A comment line in a fence is prose about the commands, not one.
	const fenced = [...text.matchAll(fence)].map(([, , body = ""]) =>
		body
			.split("\n")
			.filter((line) => !/^\s*(#|\/\/)/.test(line))
			.join("\n"),
	);
	const prose = text.replace(fence, "");
	return [
		...fenced,
		...[...prose.matchAll(/`([^`\n]+)`/g)].map(([, c = ""]) => c),
	];
};

// Every `pnpm <command>` in a doc's code must be a package.json script or one of pnpm's own
// commands, so a renamed script cannot leave a doc telling an agent to run something that is gone.
// A binary goes through `pnpm exec`, which is not checked: removing a piece can take its binary
// (shadcn) while the docs that name it stay.
export const agentDocsCommandsMissing = ({
	commands,
	docs,
}: {
	commands: Set<string>;
	docs: AgentDoc[];
}): string[] =>
	docs.flatMap(({ path, text }) => [
		...new Set(
			agentDocCode(text)
				.flatMap((code) => [
					...code.matchAll(
						/(?:^|[\s(&|;"])pnpm\s+(?:-\S+(?:\s+(?!-)[^\s-]\S*)?\s+)*(?:run\s+)?([a-z][\w:.-]*)/g,
					),
				])
				.map(([, command = ""]) => command)
				.filter(
					(command) => !commands.has(command) && !pnpmBuiltins.has(command),
				)
				.map(
					(command) =>
						`${path}: names pnpm ${command}, which is no script in package.json and no pnpm command (run a binary with pnpm exec)`,
				),
		),
	]);

// The scripts in `root`'s package.json.
const scriptsRead = (root: URL): string[] =>
	Object.keys(
		(
			JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as {
				scripts?: Record<string, string>;
			}
		).scripts ?? {},
	);

// Checks the AGENTS.md under `root` and every file in its docs/agents/ folder. The `pnpm` commands
// they name must exist in one of `commandRoots` (a walkthrough in the monorepo's root names the
// Template's commands too).
export const agentDocsViolationsRead = ({
	agentsMaxBytes,
	commandRoots,
	root,
}: {
	agentsMaxBytes: number;
	commandRoots: URL[];
	root: URL;
}): string[] => {
	const isFile = (path: string) =>
		statSync(new URL(path, root), { throwIfNoEntry: false })?.isFile() ?? false;
	const docsDir = new URL("docs/agents/", root);
	const docPaths = statSync(docsDir, { throwIfNoEntry: false })
		? readdirSync(docsDir, { encoding: "utf8", recursive: true })
				.map((name) => `docs/agents/${name.replaceAll("\\", "/")}`)
				// Dotfiles (.DS_Store) are the OS's, not the project's.
				.filter((path) => !/(^|\/)\./.test(path) && isFile(path))
		: [];
	const docs = ["AGENTS.md", ...docPaths].map((path) => ({
		path,
		text: readFileSync(new URL(path, root), "utf8"),
	}));
	const commands = new Set(commandRoots.flatMap(scriptsRead));
	return [
		...agentDocsViolations({ docs, exists: isFile, agentsMaxBytes }),
		...agentDocsCommandsMissing({ commands, docs }),
	];
};
