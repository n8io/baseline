import { once } from "node:events";
import {
	type DisposableTempDir,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { answersWrite } from "../scripts/answers-write.ts";
import { appCreateArgsRead } from "../scripts/app-create-args.ts";
import { baselinePackagesPinned } from "../scripts/baseline-packages-pinned.ts";
import { ciDispatch } from "../scripts/ci-dispatch.ts";
import { envFilesWrite } from "../scripts/env-files-write.ts";
import { glossaryTerm } from "../scripts/glossary-term.ts";
import { mergeSettingsCall } from "../scripts/merge-settings-call.ts";
import { npmVersionsWait } from "../scripts/npm-versions-wait.ts";
import { piecesRemovalOrder } from "../scripts/pieces-removal-order.ts";
import { releaseWarning } from "../scripts/release-warning.ts";
import { repositoryFromRemote } from "../scripts/repository-from-remote.ts";
import { requiredJobs } from "../scripts/required-jobs.ts";
import { rulesetBodyCreate } from "../scripts/ruleset-body-create.ts";
import { rulesetChangesFind } from "../scripts/ruleset-changes-find.ts";
import { rulesetReconcile } from "../scripts/ruleset-reconcile.ts";
import { securityUpdatesCalls } from "../scripts/security-updates-calls.ts";
import { argsReadCapture } from "./args-read-capture.ts";

const projectCreate = (): DisposableTempDir => {
	const folder = mkdtempDisposableSync(join(tmpdir(), "app-create-test-"));
	const directory = folder.path;
	writeFileSync(
		join(directory, ".env.development"),
		"APP_ENV=development\nAUTHN_SECRET=template-secret\nPORT=3000\n",
	);
	return folder;
};
const read = (directory: string, path: string) =>
	readFileSync(join(directory, path), "utf8");

// A registry on localhost that serves a version document only after `versions[path]` misses, and a
// package's packument (listing every version named for it) only after `packuments[path]` misses.
const registryServe = async (
	versions: Record<string, number>,
	packuments: Record<string, number> = {},
) => {
	const asked: string[] = [];
	const server = createServer((request, response) => {
		const path = request.url ?? "";
		asked.push(path);
		const misses = versions[path] ?? packuments[path];
		const served =
			misses !== undefined && asked.filter((p) => p === path).length > misses;
		const listed = Object.keys(versions)
			.filter((key) => key.startsWith(`${path}/`))
			.map((key) => key.slice(path.length + 1));
		response.writeHead(served ? 200 : 404).end(
			path in packuments
				? JSON.stringify({
						versions: Object.fromEntries(listed.map((v) => [v, {}])),
					})
				: "{}",
		);
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("the registry did not listen on a port");
	const { port } = address;
	return {
		asked,
		registry: Object.assign(new URL("http://127.0.0.1"), { port: String(port) })
			.origin,
		[Symbol.asyncDispose]: async () => {
			server.close();
			await once(server, "close");
		},
	};
};

describe("app-create", () => {
	it("names the glossary term context-create and model-create look for", () => {
		expect(glossaryTerm("invoice-line")).toBe("Invoice line");
		expect(glossaryTerm("customer")).toBe("Customer");
	});

	it("reads the flags: GitHub by default, --no-github renders only, --github-only does GitHub only", () => {
		expect(
			appCreateArgsRead(["--name", "golf", "--description", "Golf."]),
		).toEqual({
			description: "Golf.",
			mode: "all",
			name: "golf",
			owner: null,
			without: [],
		});
		expect(appCreateArgsRead(["--without", "sdk, cli,sdk"])?.without).toEqual([
			"sdk",
			"cli",
		]);
		expect(piecesRemovalOrder(["redis", "sdk", "cache", "cli"])).toEqual([
			"cache",
			"cli",
			"redis",
			"sdk",
		]);
		expect(() => appCreateArgsRead(["--without", "sdk,nope"])).toThrow(
			"nope, which is not a Piece",
		);
		expect(() =>
			appCreateArgsRead(["--github-only", "--without", "sdk"]),
		).toThrow("has no effect");
		expect(appCreateArgsRead(["--no-github"])?.mode).toBe("render");
		expect(
			appCreateArgsRead(["--github-only", "--owner", "n8io"]),
		).toMatchObject({
			mode: "github",
			owner: "n8io",
		});
		expect(() => appCreateArgsRead(["--github-only", "--no-github"])).toThrow(
			"cannot go together",
		);
		expect(() =>
			appCreateArgsRead(["--github-only", "--name", "golf"]),
		).toThrow("reads the name and description from the render");
	});

	// In this process: appCreateArgsRead is what the script's main runs first, and it stops there
	// for both. Two cold Node processes only added their boot, seconds on a busy CI runner.
	it("prints the usage for --help, and the error and usage with exit code 1 for a flag it does not know", () => {
		const help = argsReadCapture(() => appCreateArgsRead(["--help"]));
		expect(help.status).toBe(0);
		expect(help.stdout).toContain("Usage: pnpm app-create");
		// The first bounded context is the first pull request's job now.
		const unknown = argsReadCapture(() =>
			appCreateArgsRead(["--domain", "golfer"]),
		);
		expect(unknown.status).toBe(1);
		expect(unknown.stderr).toContain("--domain");
		expect(unknown.stderr).toContain("Usage: pnpm app-create");
	});

	it("warns when main holds changesets the newest release does not", () => {
		expect(
			releaseWarning({
				changesets: 3,
				checkoutRelease: "7.1.0",
				release: "7.1.0",
			}),
		).toBe("main holds 3 unreleased changesets; this Project gets app@7.1.0.");
		expect(
			releaseWarning({
				changesets: 1,
				checkoutRelease: "7.1.0",
				release: "7.1.0",
			}),
		).toBe("main holds 1 unreleased changeset; this Project gets app@7.1.0.");
		expect(
			releaseWarning({
				changesets: 0,
				checkoutRelease: "7.1.0",
				release: "7.1.0",
			}),
		).toBeNull();
		expect(
			releaseWarning({
				changesets: 0,
				checkoutRelease: "7.0.0",
				release: "7.1.0",
			}),
		).toBe(
			"This baseline checkout is app@7.0.0 and the newest release is app@7.1.0; this Project gets app@7.1.0.",
		);
	});

	it("waits on the @n8io/baseline-* versions the release pins", () => {
		expect(
			baselinePackagesPinned(
				JSON.stringify({
					dependencies: {
						"@n8io/baseline-http": "^2.1.0",
						"@n8io/baseline-id": "~1.0.0",
						react: "^19.0.0",
					},
				}),
			),
		).toEqual([
			{ name: "@n8io/baseline-http", version: "2.1.0" },
			{ name: "@n8io/baseline-id", version: "1.0.0" },
		]);
	});

	it("polls npm until it serves every pinned version, with one status line", async () => {
		await using fake = await registryServe(
			{
				"/@n8io/baseline-http/2.1.0": 2,
				"/@n8io/baseline-id/1.0.0": 0,
			},
			{ "/@n8io/baseline-http": 0, "/@n8io/baseline-id": 0 },
		);
		const lines: string[] = [];
		await npmVersionsWait({
			intervalMs: 10,
			log: (line) => lines.push(line),
			packages: [
				{ name: "@n8io/baseline-http", version: "2.1.0" },
				{ name: "@n8io/baseline-id", version: "1.0.0" },
			],
			registry: fake.registry,
			timeoutMs: 60_000,
		});

		expect(lines).toEqual([
			"Waiting for npm to serve @n8io/baseline-http@2.1.0: a fresh release takes a few minutes. Checking again after 0.01 s, then less often, for up to 1 min.",
		]);
		// A served version is not asked again.
		expect(fake.asked.filter((p) => p.includes("baseline-id"))).toHaveLength(2);
		expect(fake.asked.filter((p) => p.includes("baseline-http"))).toHaveLength(
			4,
		);
	});

	it("keeps waiting while the packument lags the version document", async () => {
		await using fake = await registryServe(
			{ "/@n8io/baseline-id/1.0.0": 0 },
			{ "/@n8io/baseline-id": 2 },
		);
		await npmVersionsWait({
			intervalMs: 10,
			log: () => {},
			packages: [{ name: "@n8io/baseline-id", version: "1.0.0" }],
			registry: fake.registry,
			timeoutMs: 60_000,
		});

		expect(fake.asked.filter((p) => p === "/@n8io/baseline-id")).toHaveLength(
			3,
		);
	});

	it("stops waiting on npm after the timeout and names what is missing", async () => {
		await using fake = await registryServe({});
		await expect(
			npmVersionsWait({
				intervalMs: 10,
				log: () => {},
				packages: [{ name: "@n8io/baseline-http", version: "9.0.0" }],
				registry: fake.registry,
				timeoutMs: 50,
			}),
		).rejects.toThrow("npm still does not serve @n8io/baseline-http@9.0.0");
	});

	describe("ciDispatch", () => {
		const ghScript = (answers: (string | Error)[]) => {
			const calls: string[][] = [];
			const gh = async (args: string[]) => {
				calls.push(args);
				const answer = answers.shift() ?? "";
				if (answer instanceof Error) throw answer;
				return answer;
			};
			return { calls, gh };
		};
		const url = "https://github.com/acme/x/actions/runs/1";

		it("prints the run's URL when it shows up on a later poll", async () => {
			const { calls, gh } = ghScript(["", "", "", url]);

			expect(
				await ciDispatch({ gh, intervalMs: 1, repository: "acme/x" }),
			).toBe(`CI is running on main: ${url}`);
			expect(calls.map((c) => c[1])).toEqual(["run", "list", "list", "list"]);
		});

		it("says the run was started, not failed, when it never shows up", async () => {
			const { gh } = ghScript(["", ...Array<string>(3).fill("")]);

			expect(
				await ciDispatch({
					attempts: 3,
					gh,
					intervalMs: 1,
					repository: "acme/x",
				}),
			).toBe(
				"CI was started on main; its run has not shown up in the list yet, find it at https://github.com/acme/x/actions/workflows/ci.yml",
			);
		});

		it("says CI could not start when the dispatch fails", async () => {
			const { calls, gh } = ghScript([new Error("HTTP 404")]);

			expect(
				await ciDispatch({
					attempts: 1,
					gh,
					intervalMs: 1,
					repository: "acme/x",
				}),
			).toBe(
				"Could not start CI on main; run it from https://github.com/acme/x/actions/workflows/ci.yml",
			);
			expect(calls).toHaveLength(1);
		});

		it("retries a dispatch GitHub has not indexed yet, but not a missing workflow_dispatch", async () => {
			const early = ghScript([new Error("HTTP 404"), "", url]);
			expect(
				await ciDispatch({
					gh: early.gh,
					intervalMs: 1,
					repository: "acme/x",
				}),
			).toBe(`CI is running on main: ${url}`);

			const never = ghScript([new Error("no workflow_dispatch trigger")]);
			expect(
				await ciDispatch({
					gh: never.gh,
					intervalMs: 1,
					repository: "acme/x",
				}),
			).toContain("Could not start CI");
			expect(never.calls).toHaveLength(1);
		});
	});

	it("reads owner/name from the origin --github-only runs against", () => {
		expect(repositoryFromRemote("https://github.com/acme/golf.git\n")).toBe(
			"acme/golf",
		);
		expect(repositoryFromRemote("git@github.com:acme/golf.git")).toBe(
			"acme/golf",
		);
		expect(repositoryFromRemote("https://github.com/acme/golf")).toBe(
			"acme/golf",
		);
		expect(repositoryFromRemote("/tmp/elsewhere")).toBeNull();
	});

	it("writes a fresh AUTHN_SECRET for development", () => {
		using folder = projectCreate();
		const directory = folder.path;
		envFilesWrite(directory);
		const secret = /^AUTHN_SECRET=(.*)$/m.exec(
			read(directory, ".env.development"),
		)?.[1];

		expect(secret).toMatch(/^[\w-]{43}$/);
		expect(read(directory, ".env.development")).toContain("PORT=3000\n");
		using second = projectCreate();
		envFilesWrite(second.path);
		expect(read(second.path, ".env.development")).not.toContain(
			`AUTHN_SECRET=${secret}`,
		);
	});

	it("saves the answers template-upgrade reads back in .template.json", () => {
		using folder = projectCreate();
		const directory = folder.path;
		answersWrite({
			directory,
			answers: {
				description: "Invoices.",
				name: "invoicing",
				release: "1.0.1",
			},
		});

		expect(JSON.parse(read(directory, ".template.json"))).toEqual({
			description: "Invoices.",
			release: "1.0.1",
		});
	});

	// `gate` is the one required check: it needs every other job, so a new job never changes the ruleset.
	it("requires only ci / gate, and gate needs every other app-ci.yml job", () => {
		const workflow = readFileSync(
			join(import.meta.dirname, "../.github/workflows/app-ci.yml"),
			"utf8",
		);
		const jobs = [...workflow.matchAll(/^ {2}([a-z-]+):$/gm)]
			.map((m) => m[1])
			.filter((job) => job !== "gate");
		const needs = /^ {2}gate:\n {4}needs:\n +\[([^\]]*)\]$/m
			.exec(workflow)?.[1]
			?.split(",")
			.map((name) => name.trim())
			.filter(Boolean);

		expect([...requiredJobs]).toEqual(["gate"]);
		expect(needs?.sort()).toEqual(jobs.sort());
	});

	it("protects main like baseline's own: no deletion, no force push, squash only, the checks, no bypass", () => {
		const body = rulesetBodyCreate();
		const rule = (type: string) => body.rules.find((r) => r.type === type);

		expect(body).toMatchObject({
			bypass_actors: [],
			conditions: { ref_name: { include: ["~DEFAULT_BRANCH"] } },
			enforcement: "active",
			name: "ci",
			target: "branch",
		});
		expect(body.rules.map((r) => r.type).sort()).toEqual([
			"deletion",
			"non_fast_forward",
			"pull_request",
			"required_status_checks",
		]);
		expect(rule("pull_request")?.parameters).toMatchObject({
			allowed_merge_methods: ["squash"],
			required_approving_review_count: 0,
		});
		expect(rule("required_status_checks")?.parameters).toEqual({
			do_not_enforce_on_create: false,
			required_status_checks: requiredJobs.map((job) => ({
				context: `ci / ${job}`,
			})),
			strict_required_status_checks_policy: false,
		});
	});

	it("sets the repository to squash-only merging and deletes merged branches", () => {
		expect(mergeSettingsCall("n8io/x")).toEqual([
			"api",
			"--method",
			"PATCH",
			"repos/n8io/x",
			"-F",
			"allow_squash_merge=true",
			"-F",
			"allow_merge_commit=false",
			"-F",
			"allow_rebase_merge=false",
			"-F",
			"delete_branch_on_merge=true",
		]);
	});

	describe("ruleset reconcile", () => {
		// What GitHub answers: ids and defaults added, rules and checks in another order.
		const stored = () => {
			const { rules, ...rest } = rulesetBodyCreate();
			return {
				...rest,
				id: 7,
				rules: [...rules].reverse().map((r) =>
					r.type === "pull_request"
						? {
								...r,
								parameters: {
									required_approving_review_count: 0,
									require_extra_approval_for_unattributed_changes: true,
									required_reviewers: [],
									...r.parameters,
								},
							}
						: r.type === "required_status_checks"
							? {
									...r,
									parameters: {
										...r.parameters,
										required_status_checks: [
											...(Array.isArray(
												r.parameters?.["required_status_checks"],
											)
												? r.parameters["required_status_checks"]
												: []),
										].reverse(),
									},
								}
							: r,
				),
				source: "n8io/x",
				source_type: "Repository",
			};
		};
		const ghFake = (answers: { list: unknown[]; ruleset?: unknown }) => {
			const calls: { args: string[]; input?: string | undefined }[] = [];
			const gh = (args: string[], input?: string) => {
				calls.push({ args, input });
				if (args.includes("--method")) return "{}";
				return JSON.stringify(
					args.at(-1)?.includes("/rulesets?") ? answers.list : answers.ruleset,
				);
			};
			return { calls, gh };
		};

		it("creates the ruleset when there is none", () => {
			const { calls, gh } = ghFake({ list: [{ id: 1, name: "other" }] });

			expect(rulesetReconcile({ gh, repository: "n8io/x" })).toBe(
				"Created the ci ruleset on n8io/x",
			);
			expect(calls.at(-1)).toEqual({
				args: [
					"api",
					"--method",
					"POST",
					"repos/n8io/x/rulesets",
					"--input",
					"-",
				],
				input: JSON.stringify(rulesetBodyCreate()),
			});
		});

		it("updates a ruleset that differs, and says what changed", () => {
			const old = {
				...stored(),
				bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole" }],
				rules: [
					{
						parameters: {
							required_status_checks: [{ context: "ci / check" }],
							strict_required_status_checks_policy: false,
						},
						type: "required_status_checks",
					},
				],
			};
			const { calls, gh } = ghFake({
				list: [{ id: 7, name: "ci" }],
				ruleset: old,
			});

			expect(rulesetReconcile({ gh, repository: "n8io/x" })).toBe(
				"Updated the ci ruleset on n8io/x: changed bypass_actors, changed rule required_status_checks (added ci / gate; removed ci / check), added rule deletion, added rule non_fast_forward, added rule pull_request",
			);
			expect(calls.at(-1)).toEqual({
				args: [
					"api",
					"--method",
					"PUT",
					"repos/n8io/x/rulesets/7",
					"--input",
					"-",
				],
				input: JSON.stringify(rulesetBodyCreate()),
			});
		});

		it("makes no write when the ruleset already matches", () => {
			const { calls, gh } = ghFake({
				list: [{ id: 7, name: "ci" }],
				ruleset: stored(),
			});

			expect(rulesetReconcile({ gh, repository: "n8io/x" })).toBe(
				"n8io/x already has the ci ruleset as wanted",
			);
			expect(calls.map((c) => c.args.join(" "))).toEqual([
				"api repos/n8io/x/rulesets?includes_parents=false",
				"api repos/n8io/x/rulesets/7",
			]);
		});

		// app-ci.yml's next major adds `gate`, which needs every other job. A v9 Project moves its
		// ruleset when it takes that major: every old check is replaced by the one.
		it("swaps a v9 ruleset's per-job checks for ci / gate", () => {
			const current = stored();
			const checks = current.rules.find(
				(r) => r.type === "required_status_checks",
			);
			if (checks?.parameters)
				checks.parameters["required_status_checks"] = [
					"check",
					"unit",
					"integration",
					"browser",
					"pieces",
					"image",
					"sast",
				].map((job) => ({ context: `ci / ${job}` }));

			expect(
				rulesetChangesFind({ current, wanted: rulesetBodyCreate() }),
			).toEqual([
				"changed rule required_status_checks (added ci / gate; removed ci / browser, ci / check, ci / image, ci / integration, ci / pieces, ci / sast, ci / unit)",
			]);
		});

		it("reports a changed merge method", () => {
			const current = stored();
			const pull = current.rules.find((r) => r.type === "pull_request");
			if (pull?.parameters)
				pull.parameters["allowed_merge_methods"] = ["merge", "squash"];

			expect(
				rulesetChangesFind({ current, wanted: rulesetBodyCreate() }),
			).toEqual(["changed rule pull_request"]);
		});
	});

	it("turns on Dependabot alerts before Dependabot security updates", () => {
		expect(securityUpdatesCalls("n8io/x")).toEqual([
			["api", "--method", "PUT", "repos/n8io/x/vulnerability-alerts"],
			["api", "--method", "PUT", "repos/n8io/x/automated-security-fixes"],
		]);
	});
});
