import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dockerfileSecretProblems } from "./dockerfile-secret-problems.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"./**",
		"./**/.*",
		"./.*/**",
		"!./.git/**",
		"!./.react-router/**",
		"!**/*.md",
	],
	{ query: "?raw" },
);

const read = (path: string) =>
	readFileSync(new URL(`./${path}`, import.meta.url), "utf8");

// The root .node-version (apps/app/ in baseline, the Project's own root elsewhere).
const nodeMajorRead = (): string => {
	const path = existsSync(new URL("./.node-version", import.meta.url))
		? "./.node-version"
		: "../../.node-version";
	return readFileSync(new URL(path, import.meta.url), "utf8")
		.trim()
		.replace(/^v/, "")
		.split(".")[0] as string;
};

type Instruction = { args: string; keyword: string };

// One entry per instruction: comments dropped, backslash continuations joined.
const instructionsParse = (text: string): Instruction[] =>
	text
		.split("\n")
		.filter((line) => !line.trimStart().startsWith("#"))
		.join("\n")
		.replaceAll(/\\\n/g, " ")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "")
		.map((line) => {
			const [keyword = "", ...rest] = line.split(/\s+/);
			return { args: rest.join(" "), keyword: keyword.toUpperCase() };
		});

const dockerfile = read("Dockerfile");
const instructions = instructionsParse(dockerfile);
const stages = instructions.reduce<Instruction[][]>((all, instruction) => {
	if (instruction.keyword === "FROM") {
		all.push([]);
	}
	all.at(-1)?.push(instruction);
	return all;
}, []);
const runtime = stages.at(-1) ?? [];
const packageManagers = /\b(pnpm|npm|npx|yarn|corepack)\b/;
const preloadEnv = 'NODE_OPTIONS="--import /app/src/preload.ts"';
// The tracing preloads, which only src/preload.ts may name. Tests and vitest load
// varlock/auto-load alone, so it is checked in src/preload.ts but allowed elsewhere.
const tracingModules = [
	"@n8io/baseline-telemetry/register",
	"import-in-the-middle/register-hooks.mjs",
];

// Every entry the image runs: the CMD, and each command compose passes.
const entries = (): string[][] => {
	const commands = instructions
		.filter(({ keyword }) => keyword === "CMD" || keyword === "ENTRYPOINT")
		.map(({ args }) => JSON.parse(args) as string[]);
	const compose = read("compose.yaml");
	const composeCommands = [...compose.matchAll(/command:\s*(\[[^\]]*\])/g)].map(
		([, list = "[]"]) =>
			JSON.parse(list.replaceAll(/,\s*\]/g, "]")) as string[],
	);
	return [...commands, ...composeCommands];
};

describe("Dockerfile", () => {
	it("builds from node:<.node-version major>-alpine pinned by digest in every FROM", () => {
		const major = nodeMajorRead();
		const froms = instructions.filter(({ keyword }) => keyword === "FROM");
		expect(froms).toHaveLength(2);
		for (const { args } of froms) {
			expect(
				args,
				`.node-version says Node ${major}: set each FROM to node:${major}-alpine@sha256:<digest> (digest: docker buildx imagetools inspect node:${major}-alpine)`,
			).toMatch(
				new RegExp(`^node:${major}-alpine@sha256:[0-9a-f]{64}( AS \\w+)?$`),
			);
		}
	});

	it("installs the pnpm version package.json pins", () => {
		const { packageManager } = JSON.parse(read("package.json")) as {
			packageManager: string;
		};
		expect(dockerfile).toContain(`npm install --global ${packageManager}`);
	});

	it("hands the build's commit to the source map upload and to every entry", () => {
		const [build = []] = stages;
		const declared = (stage: Instruction[]) =>
			stage.some(
				({ args, keyword }) => keyword === "ARG" && args === "APP_RELEASE",
			);
		expect(declared(build)).toBe(true);
		expect(declared(runtime)).toBe(true);
		expect(runtime).toContainEqual({
			args: "APP_RELEASE=$APP_RELEASE",
			keyword: "ENV",
		});
		for (const name of ["image-publish", "deploy"]) {
			expect(read(`.github/workflows/${name}.yml`)).toContain(
				`build-args: APP_RELEASE=\${{ github.sha }}`,
			);
		}
	});

	it("probes /livez on the health port with node, without the preload, in a HEALTHCHECK", () => {
		const checks = runtime.filter(({ keyword }) => keyword === "HEALTHCHECK");
		expect(checks).toHaveLength(1);
		expect(checks[0]?.args).toMatch(/CMD NODE_OPTIONS= node -e /);
		expect(checks[0]?.args).toContain("/livez");
		expect(checks[0]?.args).toContain("HEALTH_PORT");
		expect(checks[0]?.args).not.toMatch(/\b(curl|wget)\b/);
	});

	it("runs each compose image service under an init", () => {
		const compose = read("compose.yaml");
		const built = compose
			.split("\n")
			.filter((l) => l === "    build: .").length;
		expect(built).toBeGreaterThan(0);
		expect(
			compose.split("\n").filter((l) => l === "    init: true"),
		).toHaveLength(built);
	});

	it("builds with no registry token or secret in a layer; a secret mount by id is the way", () => {
		expect(dockerfileSecretProblems(dockerfile)).toEqual([]);
	});

	it("turns off varlock's telemetry in every entry, so a production process sends nothing to ph.varlock.dev", () => {
		const env = instructions
			.filter(({ keyword }) => keyword === "ENV")
			.map(({ args }) => args)
			.join(" ");

		expect(env).toMatch(/\bDO_NOT_TRACK=1\b/);
	});

	it("preloads src/preload.ts for every entry through one NODE_OPTIONS line", () => {
		const options = instructions.filter(
			({ args, keyword }) => keyword === "ENV" && args.includes("NODE_OPTIONS"),
		);
		expect(options).toEqual([{ args: preloadEnv, keyword: "ENV" }]);
		expect(runtime).toContainEqual({ args: preloadEnv, keyword: "ENV" });
	});

	it("runs every entry in exec form as node <entry>, with no preload flags", () => {
		const commands = instructions.filter(
			({ keyword }) => keyword === "CMD" || keyword === "ENTRYPOINT",
		);
		expect(commands.map(({ keyword }) => keyword)).toEqual(["CMD"]);
		expect(commands[0]?.args.startsWith("[")).toBe(true);
		const all = entries();
		expect(all.map((entry) => entry.at(-1))).toEqual([
			"build/server/index.js",
			// piece-start: queue
			"src/worker.ts",
			// piece-end: queue
		]);
		for (const entry of all) {
			expect(entry).toHaveLength(2);
			expect(entry[0]).toBe("node");
			expect(entry.join(" ")).not.toMatch(packageManagers);
		}
	});

	it("names its other entries in its comments", () => {
		// piece-start: queue
		expect(dockerfile).toContain('worker:  ["node", "src/worker.ts"]');
		expect(dockerfile).toContain(
			'blocked-keys: ["node", "src/blocked-keys.ts"]',
		);
		// piece-end: queue
		expect(dockerfile).toContain('migrate: ["node", "src/migrate.ts"]');
		expect(dockerfile).toMatch(/30 s grace period/);
	});

	it("runs as node with production settings", () => {
		expect(runtime.filter(({ keyword }) => keyword === "USER")).toEqual([
			{ args: "node", keyword: "USER" },
		]);
		expect(runtime).toContainEqual({
			args: "NODE_ENV=production APP_ENV=production",
			keyword: "ENV",
		});
		expect(
			runtime.some(
				({ args, keyword }) => keyword === "RUN" || packageManagers.test(args),
			),
		).toBe(false);
	});

	it("leaves source maps and type declarations out of the production node_modules", () => {
		const production = instructions.find(
			({ args, keyword }) => keyword === "RUN" && args.includes("--prod"),
		);
		expect(production?.args).toMatch(
			/ && find node_modules -type f \\\( -name '\*\.map' -o -name '\*\.d\.ts' -o -name '\*\.d\.mts' -o -name '\*\.d\.cts' \\\) -delete$/,
		);
	});

	it("copies migrations, .env.schema and .env.production and no other env file", () => {
		const copies = runtime
			.filter(({ keyword }) => keyword === "COPY")
			.map(({ args }) => args);
		expect(copies).toContain("--from=build /app/migrations ./migrations");
		const envFiles = copies.flatMap(
			(args) => args.match(/\S*\.env[^\s/]*/g) ?? [],
		);
		expect(envFiles.map((path) => path.replace(/^\/app\//, ""))).toEqual([
			".env.schema",
			".env.production",
		]);
		// The runtime stage copies only named build outputs, never the build context.
		expect(copies.every((args) => args.startsWith("--from=build /"))).toBe(
			true,
		);
	});

	it("leaves clients/ (the SDK and CLI packages) out of the build context and the image", () => {
		expect(read(".dockerignore").split("\n")).toContain("clients");
		const copies = runtime.filter(({ keyword }) => keyword === "COPY");
		expect(copies.some(({ args }) => args.includes("clients"))).toBe(false);
	});
});

describe("deploy", () => {
	it("keeps the development and test env files out of the build context", () => {
		const ignored = read(".dockerignore").split("\n");
		expect(ignored).toContain(".env.development");
		expect(ignored).toContain(".env.test");
	});

	it("publishes every compose port on 127.0.0.1 only", () => {
		const ports = [...read("compose.yaml").matchAll(/^\s+- "([^"]*:\d+)"$/gm)];
		expect(ports.length).toBeGreaterThan(0);
		for (const [, port = ""] of ports) {
			expect(port.startsWith("127.0.0.1:")).toBe(true);
		}
	});

	it("runs every Kubernetes pod to the restricted profile, read-only, with resources and no token", () => {
		const manifest = read("deploy/kubernetes.yaml");
		const count = (text: string) => manifest.split(text).length - 1;
		const pods =
			count("terminationGracePeriodSeconds") + count("restartPolicy: Never");
		const containers = count("image: ghcr.io/OWNER/PROJECT:TAG");
		expect(containers).toBe(pods);
		for (const text of [
			"automountServiceAccountToken: false",
			"type: RuntimeDefault",
			"runAsNonRoot: true",
			"readOnlyRootFilesystem: true",
			"allowPrivilegeEscalation: false",
			"capabilities: { drop: [ALL] }",
			"resources:",
			"volumeMounts: [{ name: tmp, mountPath: /tmp }]",
		]) {
			expect(count(text), text).toBe(pods);
		}
		expect(manifest).toContain("kind: NetworkPolicy");
		expect(manifest).toContain("policyTypes: [Ingress, Egress]");
	});
});

describe("src/preload.ts", () => {
	it("is the only file that names the tracing preloads", () => {
		const skipped = /(^|\/)(node_modules|build|\.git|\.react-router)(\/|$)/;
		const root = fileURLToPath(new URL("./", import.meta.url));
		// Prunes the skipped directories before descending into them: a recursive readdir lists all of
		// node_modules first, which is what made this test exceed its 5 s budget on CI.
		const filesUnder = (dir: string): string[] =>
			readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
				const path = join(dir, entry.name);
				if (entry.isDirectory()) {
					return skipped.test(relative(root, path)) ? [] : filesUnder(path);
				}
				return entry.isFile() ? [path] : [];
			});
		const offenders = filesUnder(root)
			.map((file) => relative(root, file))
			.filter(
				(path) =>
					!skipped.test(path) &&
					// Docs may name a preload; only code can load one.
					!path.endsWith(".md") &&
					!["dockerfile.test.ts", "src/preload.ts"].includes(path),
			)
			.filter((path) => {
				const text = readFileSync(
					new URL(`./${path}`, import.meta.url),
					"utf8",
				);
				return tracingModules.some((name) => text.includes(name));
			});
		expect(offenders).toEqual([]);
		const preload = read("src/preload.ts");
		for (const name of ["varlock/auto-load", ...tracingModules]) {
			expect(preload).toContain(`"${name}"`);
		}
	});
});

describe("image-budget.json", () => {
	it("holds a whole number of megabytes", () => {
		const budget = JSON.parse(read("image-budget.json")) as unknown;
		expect(budget).toEqual({ megabytes: expect.any(Number) });
		expect(Number.isInteger((budget as { megabytes: number }).megabytes)).toBe(
			true,
		);
	});
});

describe(".npmrc", () => {
	// pnpm reads only auth and registry lines from .npmrc and ignores the rest, so settings
	// belong in pnpm-workspace.yaml. Checks the workspace root's file too (../../ in baseline).
	it("holds only auth and registry lines", () => {
		const root = existsSync(new URL("./pnpm-workspace.yaml", import.meta.url))
			? "./"
			: "../../";
		const settings = [...new Set(["./.npmrc", `${root}.npmrc`])]
			.map((path) => new URL(path, import.meta.url))
			.filter((url) => existsSync(url))
			.flatMap((url) => readFileSync(url, "utf8").split("\n"))
			.map((line) => line.trim())
			.filter((line) => line !== "" && !/^[#;]/.test(line))
			.filter(
				(line) =>
					!/^(@[\w.-]+:)?registry=|^\/\/[^=]+:(_authToken|_auth|_password|username|email|certfile|keyfile)=/.test(
						line,
					),
			);
		expect(settings).toEqual([]);
	});
});
