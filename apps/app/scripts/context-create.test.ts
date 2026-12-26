import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempDisposableSync,
	readdirSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	contextFilesCreate,
	contextGlossaryText,
	contextNextStepsText,
	contextRefusal,
} from "./context-create.ts";
import {
	filesRead,
	filesWrite,
	templateFilesRender,
} from "./template-render-tree.ts";
import { usageErrorExpect } from "./usage-error-expect.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"../**",
		"../**/.*",
		"../.*/**",
		"!../.git/**",
		"!../.react-router/**",
		"!**/*.md",
	],
	{ query: "?raw" },
);
import.meta.glob(["../CONTEXT.md", "../CONTEXT-MAP.md"], { query: "?raw" });

const appRoot = new URL("../", import.meta.url);
const contextsUrl = new URL("src/contexts/", appRoot);
const template =
	existsSync(contextsUrl) &&
	readdirSync(contextsUrl)
		.filter((name) => !name.startsWith("."))
		.join() === "foo";

describe("contextRefusal", () => {
	it("refuses a context that exists or that the map does not list", () => {
		using folder = mkdtempDisposableSync(join(tmpdir(), "context-create-"));
		const app = folder.path;
		writeFileSync(
			join(app, "CONTEXT-MAP.md"),
			"## Contexts\n\n| Context | Language |\n| --- | --- |\n| `billing` | [x](src/contexts/billing/CONTEXT.md) |\n| `crm` | [x](src/contexts/crm/CONTEXT.md) |\n",
		);
		mkdirSync(join(app, "src/contexts/crm"), { recursive: true });

		expect(
			contextRefusal({ appDirectory: app, context: "billing" }),
		).toBeUndefined();
		expect(contextRefusal({ appDirectory: app, context: "vendor" })).toContain(
			"CONTEXT-MAP.md lists no vendor",
		);
		expect(contextRefusal({ appDirectory: app, context: "crm" })).toContain(
			"src/contexts/crm/ already exists",
		);
		expect(contextRefusal({ appDirectory: app, context: "foo-two" })).toContain(
			"example name",
		);
		// Only the word foo: the render leaves food and football alone.
		expect(contextRefusal({ appDirectory: app, context: "food" })).toContain(
			"CONTEXT-MAP.md lists no food",
		);
		expect(contextRefusal({ appDirectory: app, context: "Billing" })).toContain(
			"not kebab-case",
		);
	});
});

describe("contextGlossaryText", () => {
	it("leaves the language for the Models' terms", () => {
		expect(contextGlossaryText({ context: "order-desk" })).toBe(
			"# Order desk\n\nWhat the order desk context does and the Models it holds, in a sentence or two.\n\n## Language\n",
		);
	});
});

describe("contextNextStepsText", () => {
	it("points at model-create and each ACL to fill", () => {
		const text = contextNextStepsText({
			context: "billing",
			reads: ["customer"],
		});

		expect(text).toContain("pnpm model-create billing <model>");
		expect(text).toContain(
			"src/contexts/billing/adapters/outbound/billing-customer-acl.ts",
		);
	});

	it("names the ACL after the context when --reads names a Model too", () => {
		const text = contextNextStepsText({
			context: "billing",
			reads: ["identity:user"],
		});

		expect(text).toContain("adapters/outbound/billing-identity-acl.ts");
		expect(text).toContain('"| billing | identity | ACL |"');
		expect(text).not.toContain("identity:user");
	});
});

describe("the context-create command", () => {
	const script = new URL("./context-create.ts", import.meta.url).pathname;
	const command = (...args: string[]) =>
		spawnSync(process.execPath, [script, ...args], {
			cwd: appRoot,
			encoding: "utf8",
		});

	it("prints its usage for --help and exits 0", () => {
		const run = command("--help");
		expect(run.status).toBe(0);
		expect(run.stdout).toContain("Usage: pnpm context-create <context>");
	});

	// One spawn per test: each loads the whole build graph, and two in one test shared one 5 s budget.
	it.each([
		["an unknown flag", ["billing", "--bare"]],
		["no name", []],
	])(
		"prints its usage and exits 1 on %s, with no stack trace",
		(_name, args) => {
			usageErrorExpect(command(...args));
		},
	);
});

describe.runIf(template)("context-create on the template", () => {
	const files = (() => {
		if (!template) return [];
		using folder = mkdtempDisposableSync(join(tmpdir(), "context-create-"));
		const templateFull = filesRead(appRoot.pathname);
		filesWrite(
			folder.path,
			templateFilesRender(templateFull, { description: "d", name: "n" }),
		);
		return contextFilesCreate({
			appDirectory: folder.path,
			context: "billing",
			templateFull,
		});
	})();
	const file = (path: string) => files.find((f) => f.path === path)?.text ?? "";

	it("writes the context's shell with a CONTEXT.md stub and no Model", () => {
		const paths = files.map((f) => f.path);

		expect(paths).toContain("src/contexts/billing/CONTEXT.md");
		expect(paths).toContain("src/contexts/billing/application/ports.ts");
		expect(paths).toContain(
			"src/contexts/billing/adapters/outbound/billing-transaction.memory.ts",
		);
		expect(
			paths.filter((p) => p.startsWith("src/contexts/billing/domain/")),
		).toEqual([
			"src/contexts/billing/domain/errors.ts",
			"src/contexts/billing/domain/repositories.ts",
		]);
		expect(
			files.filter((f) => /\b[Ff]oo|(?<![A-Za-z])[Bb]ar(?![a-z])/.test(f.text)),
		).toEqual([]);
		expect(paths.filter((p) => p.startsWith("src/ui/"))).toEqual([]);
	});

	it("keeps the context's ports and wiring markers for model-create", () => {
		expect(file("src/contexts/billing/application/ports.ts")).toContain(
			"billingClock: Clock;",
		);
		expect(file("src/contexts/billing/application/ports.ts")).toContain(
			"// wiring: ports",
		);
		expect(file("src/contexts/billing/application/ports.ts")).not.toContain(
			"Repository",
		);
		expect(file("src/contexts/billing/index.ts")).toContain(
			"billingUseCasesCreate(billingPortsCreate(connections))",
		);
		expect(file("src/contexts/billing/index.ts")).toContain(
			"// wiring: routes",
		);
		expect(file("src/contexts.ts")).toContain(
			"billingContextCreate({ connections })",
		);
	});
});
