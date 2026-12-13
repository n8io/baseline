// What both render tests take from this checkout: its apps/app as a release would export it, and
// its packages/* in place of the published ones.
import {
	appendFileSync,
	existsSync,
	mkdtempDisposableSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { processRun } from "../../apps/app/scripts/process-run.ts";
import { templateExport } from "../../apps/app/scripts/template-render-release.ts";
import type { TemplateFile } from "../../apps/app/scripts/template-render-types.ts";
import { workspaceOverridesAdd } from "./workspace-overrides-add.ts";

const monorepo = resolve(import.meta.dirname, "../..");

// This checkout's apps/app, exported from a throwaway clone of HEAD as a release would be.
export const checkoutExport = (): TemplateFile[] => {
	using work = mkdtempDisposableSync(join(tmpdir(), "render-and-test-"));
	const clone = join(work.path, "clone");
	processRun({
		command: "git",
		args: ["clone", "--quiet", "--shared", monorepo, clone],
	});
	return templateExport(clone, "HEAD");
};

// Packs this checkout's packages/* into the project and points every @n8io/baseline-* dependency
// at the tarballs with pnpm overrides, so HEAD tests the package code that releases with this
// template. The tarballs travel in app.tar for app-ci's frozen installs; git ignores them, and the
// project's checks never read .tgz files.
export const checkoutPackagesUse = (directory: string) => {
	const folder = ".baseline-packages";
	processRun({
		command: "pnpm",
		args: [
			"-r",
			"--filter",
			"./packages/*",
			"pack",
			"--pack-destination",
			join(directory, folder),
		],
		options: { cwd: monorepo },
	});
	const overrides = readdirSync(join(monorepo, "packages")).map((name) => {
		const { name: scoped, version }: { name: string; version: string } =
			JSON.parse(
				readFileSync(join(monorepo, "packages", name, "package.json"), "utf8"),
			);
		const tarball = `${folder}/${scoped.slice(1).replace("/", "-")}-${version}.tgz`;
		if (!existsSync(join(directory, tarball))) {
			throw new Error(`pnpm pack wrote no ${tarball}`);
		}
		return `  "${scoped}": file:./${tarball}\n`;
	});
	const workspace = join(directory, "pnpm-workspace.yaml");
	writeFileSync(
		workspace,
		workspaceOverridesAdd(readFileSync(workspace, "utf8"), overrides),
	);
	appendFileSync(join(directory, ".git/info/exclude"), `/${folder}/\n`);
	// The image installs from the manifests before it copies the project, and again in /prod.
	const dockerfile = join(directory, "Dockerfile");
	let text = readFileSync(dockerfile, "utf8");
	for (const [from, to] of [
		[
			"pnpm-workspace.yaml ./\n",
			`pnpm-workspace.yaml ./\nCOPY ${folder} ${folder}\n`,
		],
		["cp package.json", "cp -R package.json"],
		["pnpm-workspace.yaml /prod/", `pnpm-workspace.yaml ${folder} /prod/`],
	] as const) {
		if (!text.includes(from)) throw new Error(`Dockerfile has no "${from}"`);
		text = text.replace(from, to);
	}
	writeFileSync(dockerfile, text);
};

// Git ignores the tarballs, but `pnpm piece-check` installs in a worktree of HEAD, where the
// overrides must find them. Call it before the commit that the check runs on.
export const checkoutPackagesTrack = (directory: string) => {
	processRun({
		command: "git",
		args: ["add", "--force", ".baseline-packages"],
		options: { cwd: directory },
	});
};
