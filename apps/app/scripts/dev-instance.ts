import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseEnv } from "node:util";
import { gitRun } from "./process-run.ts";
import { hostPortsCreate } from "./template-render-files.ts";

// A linked git worktree is its own dev instance, so several worktrees of one Project run `pnpm dev`
// at once with their own containers, volumes, ports and cookies. `pnpm dev` and `pnpm dev:reset`
// run this first. The original checkout is the Project's own instance: its name and committed ports.
// In a linked worktree it adds the instance's compose project and ports to .env.development.local,
// once, and never changes a line there: change a port in it on a clash. A service the Project adds
// later gets its port on the next run.
export const devInstanceFile = ".env.development.local";

// `<project>-<worktree folder>` in what a compose project name allows: a-z, 0-9 and hyphens.
export const devInstanceNameCreate = (project: string, folder: string) =>
	`${project}-${folder}`
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, "-")
		.replaceAll(/^-|-$/g, "");

// A linked worktree's git dir is its own; the original checkout's is the common one. Without git
// (a copy, no git binary) it is the original checkout.
export const devInstanceIsLinked = (directory: string): boolean => {
	try {
		const [gitDir, commonDir] = gitRun(directory, [
			"rev-parse",
			"--path-format=absolute",
			"--git-dir",
			"--git-common-dir",
		])
			.trim()
			.split("\n");
		return gitDir !== commonDir;
	} catch {
		return false;
	}
};

// The ports of the compose services the Project added itself: each *_HOST_PORT in .env.schema that
// the Template does not know, from 10000 to 19999, ten to an instance.
const devInstanceAddedPortsCreate = ({
	declared,
	name,
	present,
}: {
	declared: string[];
	name: string;
	present: Record<string, string | undefined>;
}): [string, number][] => {
	const known = hostPortsCreate(name);
	const first = (known["POSTGRES_HOST_PORT"] ?? 0) - 10_000;
	const items = declared.filter(
		(item) =>
			item.endsWith("_HOST_PORT") && !(item in known) && !(item in present),
	);
	// A service added later must not take a port the file already gave away.
	const taken = new Set(Object.values(present));
	const free = Array.from(
		{ length: items.length + taken.size },
		(_, index) => first + index,
	).filter((port) => !taken.has(String(port)));
	return items.map((item, index) => [item, free[index] ?? first]);
};

const devInstanceNameRead = (directory: string): string => {
	const manifest = JSON.parse(
		readFileSync(join(directory, "package.json"), "utf8"),
	) as { name: string };
	const [toplevel = directory] = gitRun(directory, [
		"rev-parse",
		"--show-toplevel",
	])
		.trim()
		.split("\n");
	const name = devInstanceNameCreate(manifest.name, basename(toplevel));
	// A folder name with no a-z or 0-9 would give the original checkout's name, stack and ports.
	if (name === devInstanceNameCreate(manifest.name, "")) {
		throw new Error(
			`dev-instance: name the worktree folder with a letter or digit, or set COMPOSE_PROJECT_NAME in ${devInstanceFile}`,
		);
	}
	return name;
};

// The instance's compose project name, writing the lines the file lacks first; undefined
// in the original checkout.
export const devInstanceWrite = (directory: string): string | undefined => {
	if (!devInstanceIsLinked(directory)) return undefined;
	const path = join(directory, devInstanceFile);
	const text = existsSync(path) ? readFileSync(path, "utf8") : "";
	const present = parseEnv(text);
	const declared = parseEnv(
		readFileSync(join(directory, ".env.schema"), "utf8"),
	);
	const written = present["COMPOSE_PROJECT_NAME"];
	const name = written || devInstanceNameRead(directory);
	const added = devInstanceAddedPortsCreate({
		declared: Object.keys(declared),
		name,
		present,
	});
	// Only the ports this Project still declares (removing the redis piece drops REDIS_HOST_PORT).
	const ports = written
		? added
		: [
				...Object.entries(hostPortsCreate(name)).filter(
					([item]) => item in declared,
				),
				...added,
			];
	if (written && ports.length === 0) return name;
	appendFileSync(
		path,
		[
			text === "" || text.endsWith("\n") ? "" : "\n",
			...(written
				? []
				: [
						"# This worktree's dev instance (scripts/dev-instance.ts). The Worker serves on HEALTH_PORT + 1.\n",
						`COMPOSE_PROJECT_NAME=${name}\n`,
					]),
			...ports.map(([item, port]) => `${item}=${port}\n`),
		].join(""),
	);
	console.info(`dev-instance: ${name}, its ports in ${devInstanceFile}`);
	return name;
};

if (import.meta.main) devInstanceWrite(process.cwd());
