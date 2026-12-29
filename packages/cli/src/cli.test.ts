import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "tsdown";
import { describe, expect, it } from "vitest";
import { cliCreate } from "./cli.ts";
import { cliTestDocument, cliTestOperations } from "./cli-test-app.ts";
import { cliTestRunCreate, cliTestUrl } from "./cli-test-run.ts";

const url = cliTestUrl;
const cli = cliTestRunCreate();

describe("cliCreate", () => {
	it("names cliCreate: document in the error for a dangling $ref", () => {
		expect(() =>
			cliCreate({
				document: { paths: { "/api/v1/foos": { $ref: "#/nope" } } },
				name: "acme-app",
				operations: {},
			}),
		).toThrow(/^cliCreate: document/);
	});

	it("calls fooCreate with the body from its flags and prints the JSON", async () => {
		const { code, stdout } = await cli.run(
			["foo", "create", "--name", "x", "--size", "3", "--tags", "a", "b"],
			{ env: { ACME_APP_URL: url } },
		);
		expect(code).toBe(0);
		expect(JSON.parse(stdout)).toEqual({
			args: [{ name: "x", size: 3, tags: ["a", "b"] }, { baseUrl: url }],
		});
	});

	it("sends a header field as a request header, never as a query or body field", async () => {
		const { stdout } = await cli.run(
			["foo", "update", "--id", "f", "--if-match", '"abc"'],
			{ env: { ACME_APP_URL: url } },
		);
		expect(JSON.parse(stdout).args).toEqual([
			"f",
			{},
			null,
			{ baseUrl: url, headers: { "If-Match": '"abc"' } },
		]);
	});

	it("passes path fields in path order, then the query, then the request", async () => {
		const assign = await cli.run([
			"--url",
			new URL("/", url).href,
			"invoice-line",
			"customer-assign",
			"--customer-id",
			"c",
			"--invoice-line-id",
			"i",
		]);
		expect(JSON.parse(assign.stdout).args).toEqual([
			"i",
			"c",
			{ baseUrl: url },
		]);
		const list = await cli.run(["foo", "list", "--name-prefix", "ab"], {
			env: {
				ACME_APP_URL: url,
			},
		});
		expect(JSON.parse(list.stdout).args).toEqual([
			{ name_prefix: "ab" },
			{ baseUrl: url },
		]);
	});

	it("orders path, body and query as the SDK takes them, with typed values", async () => {
		const flags = await cli.run(
			[
				"foo",
				"update",
				"--id",
				"f",
				"--ids",
				"4",
				"5",
				"--note",
				"123",
				"--no-dry",
			],
			{ env: { ACME_APP_URL: url } },
		);
		expect(JSON.parse(flags.stdout).args).toEqual([
			"f",
			{ ids: [4, 5], note: "123" },
			{ dry: false },
			{ baseUrl: url },
		]);
		const queryOnly = await cli.run(["foo", "update", "--id", "f", "--dry"], {
			env: {
				ACME_APP_URL: url,
			},
		});
		// With no body flag and no --data the body is an empty object.
		expect(JSON.parse(queryOnly.stdout).args).toEqual([
			"f",
			{},
			{ dry: true },
			{ baseUrl: url },
		]);
	});

	it("sends a --data array as it is, and refuses body flags on top of one", async () => {
		const array = await cli.run(["foo", "create", "--data", '["a"]'], {
			env: {
				ACME_APP_URL: url,
			},
		});
		expect(JSON.parse(array.stdout).args[0]).toEqual(["a"]);
		const mixed = await cli.run(
			["foo", "create", "--data", '["a"]', "--name", "x"],
			{ env: { ACME_APP_URL: url } },
		);
		expect(mixed).toMatchObject({
			code: 1,
			stderr: "--data is not a JSON object, so body flags cannot add to it.\n",
		});
	});

	it("sends --data as the body, from JSON or a file, under the flags", async () => {
		const file = join(cli.config, "body.json");
		await writeFile(file, '{"name":"from-file"}');
		const inline = await cli.run(
			["foo", "create", "--data", '{"name":"d","size":1}', "--size", "2"],
			{ env: { ACME_APP_URL: url } },
		);
		expect(JSON.parse(inline.stdout).args[0]).toEqual({ name: "d", size: 2 });
		const fromFile = await cli.run(["foo", "create", "--data", `@${file}`], {
			env: {
				ACME_APP_URL: url,
			},
		});
		expect(JSON.parse(fromFile.stdout).args[0]).toEqual({ name: "from-file" });
	});

	it("prints a Problem's title and code to stderr and exits 1", async () => {
		const { code, stderr, stdout } = await cli.run(
			["foo", "create", "--name", "taken"],
			{ env: { ACME_APP_URL: url } },
		);
		expect({ code, stderr, stdout }).toEqual({
			code: 1,
			stderr: "Conflict: FooNameTaken\n",
			stdout: "",
		});
	});

	it("picks the URL from --url, else --env, else ACME_APP_URL, else ACME_APP_ENV", async () => {
		const baseUrlOf = async (args: string[], env: Record<string, string>) =>
			JSON.parse(
				(await cli.run([...args, "foo", "get", "--id", "1"], { env: env }))
					.stdout,
			).args[1].baseUrl;
		const production = "https://api.acme.example";
		expect(await baseUrlOf([], { ACME_APP_ENV: "production" })).toBe(
			production,
		);
		expect(
			await baseUrlOf([], { ACME_APP_ENV: "production", ACME_APP_URL: url }),
		).toBe(url);
		expect(
			await baseUrlOf(["--env", "production"], { ACME_APP_URL: url }),
		).toBe(production);
		expect(
			await baseUrlOf(
				["--env", "production", "--url", new URL("/", url).href],
				{},
			),
		).toBe(url);
	});

	it("exits 1 naming the environments without one, or with an unknown one", async () => {
		// Five runs that share nothing.
		const [none, unknown, fromEnvVar, unlisted, empty] = await Promise.all([
			cli.run(["foo", "get", "--id", "1"]),
			cli.run(["--env", "dev", "foo", "get", "--id", "1"], {
				env: {
					ACME_APP_URL: url,
				},
			}),
			cli.run(["foo", "get", "--id", "1"], {
				env: {
					ACME_APP_ENV: "dev",
				},
			}),
			// A relative, templated or unnamed server names no environment.
			cli.run(["foo", "get", "--id", "1"], {
				env: {
					ACME_APP_ENV: "development",
					CLI_TEST_SERVERS: JSON.stringify([
						{ description: "development", url: "/" },
						{ description: "eu", url: "https://{region}.acme.example" },
						{ url: "https://api.acme.example" },
					]),
				},
			}),
			cli.run(["--env", "", "foo", "get", "--id", "1"], {
				env: {
					ACME_APP_ENV: "production",
				},
			}),
		]);
		expect(none).toMatchObject({
			code: 1,
			stderr:
				"Pick an environment with --env or ACME_APP_ENV (development, production), or set a URL with --url or ACME_APP_URL.\n",
		});
		expect(unknown).toMatchObject({
			code: 1,
			stderr: "No environment dev: pick one of development, production.\n",
		});
		expect(fromEnvVar.stderr).toBe(
			"No environment dev: pick one of development, production.\n",
		);
		expect(unlisted.stderr).toBe(
			"No environment development: pick one of none: use a URL.\n",
		);
		expect(empty).toMatchObject({ code: 1, stderr: "--env needs a value.\n" });
	});

	it("exits 1 without a required path field", async () => {
		const noId = await cli.run(["foo", "get"], { env: { ACME_APP_URL: url } });
		expect(noId.code).toBe(1);
		expect(noId.stderr).toContain("'--id <value>' not specified");
	});

	it("lists commands grouped by tag in --help, with each operation's summary", async () => {
		const root = await cli.run(["--help"]);
		expect(root.code).toBe(0);
		expect(root.stdout).toMatch(/foo\s+Foos and their names/);
		expect(root.stdout).toMatch(/invoice-line\s+customer-assign/);
		expect(root.stdout).toMatch(/login/);
		expect(root.stdout.replace(/\s+/g, " ")).toContain(
			"the environment (default ACME_APP_ENV): development, production",
		);
		const login = await cli.run(["login", "--help"]);
		expect(login.stdout).toMatch(/--env <name>/);
		const foo = await cli.run(["foo", "--help"]);
		expect(foo.stdout).toMatch(/create \[options\]\s+Create a foo/);
		expect(foo.stdout).toMatch(/get \[options\]\s+Read a foo/);
		const create = await cli.run(["foo", "create", "--help"]);
		expect(create.stdout).toContain("Create a foo with a unique name.");
		expect(create.stdout).toContain("--name <value>");
	});

	it("shows each flag's description, allowed values and default in --help", async () => {
		const { stdout } = await cli.run(["foo", "list", "--help"]);
		// commander wraps long help lines.
		const help = stdout.replace(/\s+/g, " ");
		expect(help).toContain(
			"--sort <value> sort (query): The order of the page (choices: createdAt, -createdAt, name, -name) (default: -createdAt)",
		);
		expect(help).toContain(
			"--count count (query): Count every match (default: false)",
		);
	});

	it("refuses a value outside the schema's enum before any request, and sends one inside it", async () => {
		const bogus = await cli.run(["foo", "list", "--sort", "bogus"], {
			env: {
				ACME_APP_URL: url,
			},
		});
		expect(bogus.code).toBe(1);
		expect(bogus.stdout).toBe("");
		expect(bogus.stderr).toContain(
			"Allowed choices are createdAt, -createdAt, name, -name.",
		);
		const name = await cli.run(["foo", "list", "--sort", "name", "--count"], {
			env: {
				ACME_APP_URL: url,
			},
		});
		expect(JSON.parse(name.stdout).args).toEqual([
			{ count: true, sort: "name" },
			{ baseUrl: url },
		]);
	});

	it("refuses an empty number before any operation", async () => {
		for (const value of ["", " "]) {
			const result = await cli.run(["foo", "list", "--limit", value], {
				env: { ACME_APP_URL: url },
			});
			expect(result.code).not.toBe(0);
			// The fixture operations print what they were given.
			expect(result.stdout).toBe("");
		}
	});

	it("throws when operations lacks one of the document's operations", () => {
		const { fooGet: _, ...operations } = cliTestOperations;
		expect(() =>
			cliCreate({ document: cliTestDocument, name: "acme-app", operations }),
		).toThrow(
			new TypeError(
				"cliCreate: operations has no fooGet; regenerate the SDK from this document",
			),
		);
	});
});

describe("the published types", () => {
	it("name no commander type", async () => {
		const outDir = await mkdtemp(join(tmpdir(), "cli-dts-"));
		await build({
			config: false,
			cwd: join(import.meta.dirname, ".."),
			dts: true,
			entry: ["src/index.ts"],
			logLevel: "silent",
			outDir,
		});
		const types = await readFile(join(outDir, "index.d.ts"), "utf8").catch(() =>
			readFile(join(outDir, "index.d.mts"), "utf8"),
		);
		await rm(outDir, { force: true, recursive: true });
		expect(types).toContain("cliCreate");
		expect(types).not.toMatch(/commander|\bCommand\b/);
	});
});
