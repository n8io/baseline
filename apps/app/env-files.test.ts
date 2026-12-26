import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdtempDisposableSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { childEnvCreate } from "./scripts/child-env.ts";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["./.env.*"], { query: "?raw" });

const appRoot = fileURLToPath(new URL("./", import.meta.url));
const fileRead = (name: string) => readFileSync(`${appRoot}${name}`, "utf8");
const keys = (name: string) => Object.keys(parseEnv(fileRead(name)));

// varlock itself, as `pnpm dev` and the tests load it: every required item has a value and every
// value has its type. Only the committed files count: no `.local` file, and none of this
// process's own values of the items.
// `set` stands for variables the runner sets, which win over the files.
// A load also writes src/env.d.ts beside the schema it reads (@generateTsTypes), with the docs of the
// files it loaded: a load of .env.production left that file with .env.production's comments for the
// next reader. So a load of this app's files runs on a copy of them, never on the app's own tree.
const varlockLoad = (
	appEnv: "development" | "production" | "test",
	{
		dir,
		set = {},
	}: { dir?: string; set?: Record<string, string | undefined> } = {},
) => {
	using scratch = mkdtempDisposableSync(join(tmpdir(), "env-files-load-"));
	const root = dir ?? scratch.path;
	if (dir === undefined) {
		for (const name of [".env.schema", `.env.${appEnv}`])
			copyFileSync(`${appRoot}${name}`, join(root, name));
		// The schema's plugin resolves from the node_modules beside it.
		symlinkSync(`${appRoot}node_modules`, join(root, "node_modules"));
	}
	return spawnSync(
		`${appRoot}node_modules/.bin/varlock`,
		[
			"load",
			"-p",
			join(root, ".env.schema"),
			"-p",
			join(root, `.env.${appEnv}`),
		],
		{
			cwd: root,
			encoding: "utf8",
			env: childEnvCreate({
				...Object.fromEntries(
					keys(".env.schema").map((key) => [key, undefined]),
				),
				APP_ENV: appEnv,
				DO_NOT_TRACK: "1",
				...set,
			}),
		},
	);
};

// A value of the right type for every item .env.production fetches from Infisical, as a runner
// that syncs the Infisical project into its own secret store sets them. An optional item needs no line in
// .env.test: it gets a URL, which is text too. One of another type, such as a number, needs its line.
const productionSet = () => {
	const values = parseEnv(fileRead(".env.test"));
	return Object.fromEntries(
		keys(".env.production").map((key) => [
			key,
			values[key] ?? "https://production.example.com",
		]),
	);
};

describe("env files", () => {
	const typesBefore = fileRead("src/env.d.ts");

	// Every load above runs on a copy: none writes the app's own src/env.d.ts.
	afterAll(() => {
		expect(fileRead("src/env.d.ts")).toBe(typesBefore);
	});

	it.each(["development", "test"] as const)(
		".env.%s loads against .env.schema",
		(appEnv) => {
			const { status, stderr, stdout } = varlockLoad(appEnv);
			expect({ status, stderr, stdout }).toMatchObject({ status: 0 });
		},
	);

	it("fail to load when a required item has no value", () => {
		using folder = mkdtempDisposableSync(join(tmpdir(), "env-files-"));
		const dir = folder.path;
		writeFileSync(
			join(dir, ".env.schema"),
			"# @currentEnv=$APP_ENV\n# @defaultRequired=true\n# ---\nAPP_ENV=test\nA_KEY=\n",
		);
		writeFileSync(join(dir, ".env.test"), "A_KEY=\n");
		const { status, stderr } = varlockLoad("test", { dir });
		expect({ status, stderr }).toMatchObject({
			status: 1,
			stderr: expect.stringContaining("A_KEY"),
		});
	});

	// No Infisical identity in either test, so Infisical cannot be asked.
	it("load production with no Infisical identity when every reference is already set", () => {
		const { status, stderr, stdout } = varlockLoad("production", {
			set: productionSet(),
		});
		expect({ status, stderr, stdout }).toMatchObject({ status: 0 });
	});

	it("fail to load production with no Infisical identity when one reference is not set", () => {
		const { AUTHN_SECRET: _, ...set } = productionSet();
		const { status, stderr } = varlockLoad("production", { set });
		expect({ status, stderr }).toMatchObject({
			status: 1,
			stderr: expect.stringMatching(/Invalid env vars: AUTHN_SECRET\b/),
		});
	});

	it("set only items .env.schema declares", () => {
		const declared = new Set(keys(".env.schema"));
		const undeclared = ["development", "production", "test"].flatMap((env) =>
			keys(`.env.${env}`)
				.filter((key) => !declared.has(key))
				.map((key) => `.env.${env}: ${key}`),
		);
		expect(undeclared).toEqual([]);
	});

	it("read the dev Infisical environment unless a deploy sets another", () => {
		const schema = fileRead(".env.schema");
		expect(schema).toContain("environment=$INFISICAL_ENVIRONMENT");
		expect(parseEnv(schema)["INFISICAL_ENVIRONMENT"]).toBe("dev");
		expect(Object.keys(parseEnv(fileRead(".env.production")))).not.toContain(
			"INFISICAL_ENVIRONMENT",
		);
	});

	// `allowMissing=true` is for an optional item: with no secret in Infisical it stays unset.
	// Shows only the text before "=", never a value.
	it("give production only infisical() references", () => {
		const notReferences = fileRead(".env.production")
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line !== "" && !line.startsWith("#"))
			.filter(
				(line) =>
					!/^[A-Z][A-Z0-9_]*=infisical\((?:"[^"]+")?(?:(?:(?<="), )?allowMissing=true)?\)$/.test(
						line,
					),
			)
			.map((line) => line.split("=")[0]);
		expect(notReferences).toEqual([]);
	});

	// Vite reads .env.production as it builds and knows no infisical(): it would write the reference
	// itself into the page. Set a VITE_ variable where the build runs instead.
	it("give production no VITE_ variable", () => {
		expect(
			keys(".env.production").filter((key) => key.startsWith("VITE_")),
		).toEqual([]);
	});

	// CACHE_URL and REDIS_HOST_PORT go with the Redis piece.
	it("build the development URLs from the host ports", () => {
		const development = parseEnv(fileRead(".env.development"));
		const schema = parseEnv(fileRead(".env.schema"));
		expect(development["DATABASE_URL"]).toMatch(/:\$\{POSTGRES_HOST_PORT\}\//);
		if (development["CACHE_URL"] !== undefined) {
			expect(development["CACHE_URL"]).toMatch(/:\$\{REDIS_HOST_PORT\}$/);
		}
		for (const item of [
			"HEALTH_HOST_PORT",
			"POSTGRES_HOST_PORT",
			"SERVER_HOST_PORT",
			...(development["CACHE_URL"] === undefined ? [] : ["REDIS_HOST_PORT"]),
		]) {
			expect(schema[item]).toMatch(/^\d+$/);
		}
	});

	// A shell that exports real URLs must not send unit tests to a real Postgres or Redis.
	it("runs the unit tests on memory adapters whatever the shell exports", () => {
		expect([process.env["DATABASE_URL"], process.env["CACHE_URL"]]).toEqual([
			"memory://",
			"memory://",
		]);
	});
});
