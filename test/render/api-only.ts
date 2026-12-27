// node test/render/api-only.ts <directory> [case]: renders this checkout's apps/app as app-create
// does, with the customer context, and drives the rendered Project's own `pnpm piece-remove`:
// - each of ui, live, cache, analytics, error-tracking, feature-flags, api-reference, mcp and cli removed alone, and sdk
//   after cli, and queue after live and cache, passes check, unit tests and build, and git revert of its commits gives
//   back the starting tree;
// - redis alone is refused, because the cache and live updates run on it, queue alone, because they follow each change
//   through its Events, and sdk alone, because the cli runs on it;
// - all twelve removed together, each passing check, then reverted, give back the starting tree,
//   which passes check unchanged;
// - all twelve removed, then invoice-line added with context-create and model-create, pass check, unit tests and build
//   and the built server serves the API with its security guards.
// With no case, one render serves every check. CI runs one render per case so they run side by side:
// alone-1 (ui, cache, mcp, then live, cache and queue in a chain), alone-2 (analytics, error-tracking, feature-flags,
// api-reference, cli then sdk), all (the refusals, every piece together, then the revert check) and all-serve (every
// piece together, then the served API). all and all-serve share the checks of the removals made together: all checks
// them up to the last three, all-serve those three. `pnpm piece-check` is not one of the cases: render-and-test's
// `pieces` job runs it on the render that job checks.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
	contextFilesCreate,
	contextRefusal,
} from "../../apps/app/scripts/context-create.ts";
import { modelFilesCreate } from "../../apps/app/scripts/model-create-build.ts";
import { modelRefusal } from "../../apps/app/scripts/model-create-names.ts";
import { filesFormat } from "../../apps/app/scripts/model-create-run.ts";
import type { Piece } from "../../apps/app/scripts/pieces-names.ts";
import { gitRun, processRun } from "../../apps/app/scripts/process-run.ts";
import { filesWrite } from "../../apps/app/scripts/template-render-tree.ts";
import { answersWrite } from "../../scripts/answers-write.ts";
import { appRender } from "../../scripts/app-render.ts";
import { gitCommitAll } from "../../scripts/git-commit-all.ts";
import { glossaryTerm } from "../../scripts/glossary-term.ts";
import { pnpmInheritRun } from "../../scripts/pnpm-inherit-run.ts";
import { checkoutExport, checkoutPackagesUse } from "./checkout.ts";
import { glossaryContextMapDefine, glossaryTermAdd } from "./glossary.ts";
import { lockfileTemplateRequire } from "./lockfile-template-require.ts";

const answers = { description: "An API without pages.", name: "api-only" };
const customer = {
	definition: "Someone invoice lines are billed to.",
	kebab: "customer",
	plural: "customers",
};
const invoiceLine = {
	definition: "One charge on an invoice.",
	kebab: "invoice-line",
	plural: "invoice-lines",
};

const contextAdd = ({
	directory,
	files,
	names,
}: {
	directory: string;
	files: ReturnType<typeof checkoutExport>;
	names: typeof customer;
}) => {
	glossaryContextMapDefine({ context: names.kebab, directory });
	const refusal = contextRefusal({
		appDirectory: directory,
		context: names.kebab,
	});
	if (refusal !== undefined) throw new Error(refusal);
	const shell = contextFilesCreate({
		appDirectory: directory,
		context: names.kebab,
		templateFull: files,
	});
	filesWrite(directory, shell);
	glossaryTermAdd({
		context: names.kebab,
		definition: names.definition,
		directory,
		term: glossaryTerm(names.kebab),
	});
	const refused = modelRefusal({
		model: names,
		appDirectory: directory,
		context: names.kebab,
	});
	if (refused !== undefined) throw new Error(refused);
	const model = modelFilesCreate({
		model: names,
		appDirectory: directory,
		context: names.kebab,
		templateFull: files,
	});
	filesWrite(directory, model);
	const created = [...shell, ...model].filter((f) => !f.path.endsWith(".md"));
	const paths = created.map((f) => f.path);
	// The map's new row and the context's language, as a Project's pnpm format leaves them.
	const glossaries = [
		"CONTEXT-MAP.md",
		`src/contexts/${names.kebab}/CONTEXT.md`,
	];
	filesFormat({ appDirectory: directory, paths: [...paths, ...glossaries] });
	// The context's table makes docs/schema.md stale, as model-create's own run would regenerate it.
	pnpmInheritRun(directory, ["schema-doc"]);
};

type OpenApiDocument = {
	components?: { securitySchemes?: { bearer?: unknown } };
	paths: Record<string, Record<string, { security?: unknown }>>;
	security?: unknown;
};

const openApiDocumentIs = (value: unknown): value is OpenApiDocument =>
	typeof value === "object" &&
	value !== null &&
	"paths" in value &&
	typeof value.paths === "object" &&
	value.paths !== null;

const guardFail = (what: string, res: Response) => {
	throw new Error(
		`the served API ${what}: ${res.status} ${JSON.stringify([...res.headers])}`,
	);
};

// The guards test/integration/server-wiring.test.ts proves on the production build, once more through
// @hono/node-server: the CSP and secure headers, 401 before a route reads the body, httpCsrf
// on sign-in, the __Host- session cookie, and the OpenAPI document's bearer scheme.
const apiGuardsRequire = async ({
	doc,
	openapi,
	url,
}: {
	doc: OpenApiDocument;
	openapi: Response;
	url: string;
}) => {
	const csp =
		/^base-uri 'self'; connect-src 'self'[^;]*; default-src 'self'; .*'nonce-/;
	const anonymous = await fetch(new URL("/api/v1/invoice-lines", url).href, {
		body: "{not json",
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	for (const res of [openapi, anonymous]) {
		if (
			!csp.test(res.headers.get("content-security-policy") ?? "") ||
			res.headers.get("x-content-type-options") !== "nosniff" ||
			!res.headers.get("strict-transport-security")?.startsWith("max-age=")
		) {
			guardFail("sent no CSP or secure headers", res);
		}
	}
	if (anonymous.status !== 401)
		guardFail("let an anonymous post in", anonymous);
	// The document declares the bearer scheme and requires it on every operation: no operation
	// opts out with its own `security`.
	const operations = Object.values(doc.paths).flatMap((path) =>
		Object.values(path),
	);
	if (
		!isDeepStrictEqual(doc.components?.securitySchemes?.bearer, {
			bearerFormat: "JWT",
			scheme: "bearer",
			type: "http",
		}) ||
		!isDeepStrictEqual(doc.security, [{ bearer: [] }]) ||
		operations.some((operation) => operation.security !== undefined)
	) {
		throw new Error(
			`the served API does not require the bearer scheme on every operation: ${JSON.stringify({ scheme: doc.components?.securitySchemes?.bearer, security: doc.security })}`,
		);
	}
	// The docs exemption stays in base code: without the piece the page is the API's JSON 404.
	const docs = await fetch(new URL("/api/v1/docs", url).href);
	if (
		docs.status !== 404 ||
		!(docs.headers.get("content-type") ?? "").includes("json")
	) {
		guardFail("answered /api/v1/docs with something but a JSON 404", docs);
	}
	const signIn = (origin: string) =>
		fetch(new URL("/auth/sign-in", url).href, {
			body: new URLSearchParams({ who: "dev-user" }),
			headers: { origin },
			method: "POST",
			redirect: "manual",
		});
	const crossSite = await signIn("https://evil.example");
	if (crossSite.status !== 403)
		guardFail("took a cross-site sign-in", crossSite);
	const signedIn = await signIn(url);
	const cookie = signedIn.headers
		.getSetCookie()
		.find((line) => line.startsWith("__Host-authn="));
	const flags = ["HttpOnly", "Path=/", "SameSite=Lax", "Secure"];
	const attributes = cookie?.split(/;\s*/) ?? [];
	if (
		!flags.every((flag) => attributes.includes(flag)) ||
		attributes.some((a) => a.startsWith("Domain="))
	) {
		guardFail("set no __Host- session cookie", signedIn);
	}
};

const readinessTimeoutMs = 120_000;
const readinessIntervalMs = 250;
const readinessRequestTimeoutMs = 5_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Polls the OpenAPI document until the built server answers 200: real readiness, not a fixed boot
// time. The timeout only bounds a server that never comes up; a failure carries the server's own
// stdout and stderr, and stops at once when the server exits.
const openapiAwait = async ({
	output,
	port,
	server,
}: {
	output: () => string;
	port: number;
	server: ReturnType<typeof spawn>;
}): Promise<Response> => {
	const deadline = Date.now() + readinessTimeoutMs;
	const failure = (reason: string) =>
		new Error(
			`the built server never served /api/v1/openapi.json (${reason}). Server output:\n${output() || "(none)"}`,
		);
	for (;;) {
		const res = await fetch(
			new URL(
				"/api/v1/openapi.json",
				Object.assign(new URL("http://127.0.0.1"), { port: String(port) }),
			).href,
			{
				signal: AbortSignal.timeout(readinessRequestTimeoutMs),
			},
		).catch(() => undefined);
		if (res?.status === 200) return res;
		if (server.exitCode !== null || server.signalCode !== null) {
			throw failure(
				`the server exited with ${server.exitCode ?? server.signalCode}`,
			);
		}
		if (Date.now() > deadline) {
			throw failure(
				`no 200 within ${readinessTimeoutMs}ms, last status ${res?.status ?? "none"}`,
			);
		}
		await sleep(readinessIntervalMs);
	}
};

// Serves build/server/index.js on memory adapters, waits for the OpenAPI document and checks the
// guards on what it serves.
const apiServe = async (directory: string) => {
	const port = 3_100 + Math.floor(Math.random() * 800);
	const server = spawn(
		"node",
		["--import", "./src/preload.ts", "build/server/index.js"],
		{
			cwd: directory,
			env: {
				...process.env,
				APP_ENV: "test",
				// The origin the checks below send, so the CSRF check sees the configured APP_URL.
				APP_URL: Object.assign(new URL("http://127.0.0.1"), {
					port: String(port),
				}).origin,
				HEALTH_PORT: String(port + 1),
				PORT: String(port),
			},
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	const chunks: string[] = [];
	for (const stream of [server.stdout, server.stderr]) {
		stream?.setEncoding("utf8");
		stream?.on("data", (chunk: string) => chunks.push(chunk));
	}
	const output = () => chunks.join("");
	try {
		const res = await openapiAwait({ output, port, server });
		const doc: unknown = await res.json();
		if (!openApiDocumentIs(doc)) {
			throw new Error("the served API did not answer an OpenAPI document");
		}
		if (!("/api/v1/invoice-lines" in doc.paths)) {
			throw new Error("the served API has no /api/v1/invoice-lines");
		}
		await apiGuardsRequire({
			doc,
			openapi: res,
			url: Object.assign(new URL("http://127.0.0.1"), { port: String(port) })
				.origin,
		});
	} finally {
		server.kill("SIGTERM");
		if (server.exitCode === null) await once(server, "exit");
	}
};

const git = (directory: string, args: string[]): string =>
	gitRun(directory, args).trim();

// As pieces.md says: remove, then the checks the command prints (only check when every piece
// goes), then commit, so the commit carries what check regenerates.
const pieceRemove = ({
	checked = true,
	directory,
	piece,
	scripts,
}: {
	checked?: boolean;
	directory: string;
	piece: Piece;
	scripts: string[];
}) => {
	console.log(`pnpm piece-remove ${piece}`);
	// Unchecked, the removal leaves its check and tests to another case, or to the case's one check after
	// all of them.
	pnpmInheritRun(directory, [
		"piece-remove",
		piece,
		...(checked ? [] : ["--skip-check"]),
	]);
	// The unit tests this removal reaches, as CI runs them on a pull request (`pnpm test --changed`).
	// A lockfile change reruns every test file, so each removal's --changed run costs about as much as
	// the full suite.
	if (checked) pnpmInheritRun(directory, ["test", "--changed"]);
	for (const script of scripts) pnpmInheritRun(directory, [script]);
	gitCommitAll(directory, `Remove ${piece}`);
};

const treeCleanRequire = (directory: string, after: string) => {
	const status = git(directory, ["status", "--porcelain"]);
	if (status !== "") throw new Error(`${after} changed the tree:\n${status}`);
};

// Reverts the commits after `before`, newest first, and requires the tree `before` had.
const revertTo = (directory: string, before: string) => {
	git(directory, ["revert", "--no-edit", `${before}..HEAD`]);
	const diff = git(directory, ["diff", "--stat", before, "HEAD"]);
	if (diff !== "") throw new Error(`git revert left a diff:\n${diff}`);
	pnpmInheritRun(directory, ["install"]);
	treeCleanRequire(directory, "pnpm install after the revert");
};

const casesOf = { all: 0, "all-serve": 0, "alone-1": 0, "alone-2": 0 };

// piece-remove has already run `pnpm check` on the tree it leaves, and pieceRemove runs the unit tests the
// removal reaches, so a single removal runs only the build.
const buildOnly = ["build"];

type CaseRun = (name: keyof typeof casesOf) => boolean;

// The checkout's api-only app, rendered, installed, checked and committed: where every case starts.
const appPrepare = async ({
	directory,
	files,
}: {
	directory: string;
	files: ReturnType<typeof checkoutExport>;
}) => {
	await appRender({ directory, files, answers });
	answersWrite({ directory, answers: { ...answers, release: "checkout" } });
	processRun({
		command: "git",
		args: ["init", "--quiet", "--initial-branch=main"],
		options: { cwd: directory },
	});
	checkoutPackagesUse(directory);
	pnpmInheritRun(directory, ["install", "--no-frozen-lockfile"]);
	lockfileTemplateRequire(directory, files);
	contextAdd({ directory, files, names: customer });
	pnpmInheritRun(directory, ["check"]);
	gitCommitAll(directory, "Create api-only with customer");
};

const head = (directory: string) => git(directory, ["rev-parse", "HEAD"]);

// Each Piece removed alone passes its checks and reverts.
const aloneEachRun = ({
	directory,
	run,
}: {
	directory: string;
	run: CaseRun;
}) => {
	const alone = [
		...(run("alone-1") ? (["ui", "cache", "mcp"] as const) : []),
		...(run("alone-2")
			? ([
					"analytics",
					"error-tracking",
					"feature-flags",
					"api-reference",
				] as const)
			: []),
	];
	for (const piece of alone) {
		const before = head(directory);
		pieceRemove({ directory, piece, scripts: buildOnly });
		revertTo(directory, before);
		console.log(
			`api-only: ${piece} alone passes check, its reached tests and build, and reverts`,
		);
	}
};

// Pieces removed in a chain that one removal depends on, then reverted.
const aloneChainRun = ({
	directory,
	pieces,
	summary,
}: {
	directory: string;
	pieces: Piece[];
	summary: string;
}) => {
	const before = head(directory);
	for (const piece of pieces) {
		pieceRemove({ directory, piece, scripts: buildOnly });
	}
	revertTo(directory, before);
	console.log(summary);
};

const aloneRun = ({ directory, run }: { directory: string; run: CaseRun }) => {
	aloneEachRun({ directory, run });
	if (run("alone-1")) {
		// live alone is the chain's first removal from the same tree, so the chain checks it. The cache and live updates
		// follow each change through its Events: queue after both.
		aloneChainRun({
			directory,
			pieces: ["live", "cache", "queue"],
			summary:
				"api-only: live, then cache, then queue pass check, their reached tests and build, and revert",
		});
	}
	if (run("alone-2")) {
		// The CLI runs on the SDK: cli alone, then sdk after it, each passing check, test and build.
		aloneChainRun({
			directory,
			pieces: ["cli", "sdk"],
			summary:
				"api-only: cli alone, then sdk, pass check, their reached tests and build, and revert",
		});
	}
};

// A removal out of order is refused and leaves the tree as it was.
const refusalsRequire = (directory: string) => {
	const refusals: { piece: string; says: string }[] = [
		{ piece: "redis", says: "Remove the cache" },
		{ piece: "queue", says: "Remove the cache" },
		{ piece: "sdk", says: "Remove the cli" },
	];
	for (const { piece, says } of refusals) {
		const refused = spawnSync("pnpm", ["piece-remove", piece], {
			cwd: directory,
			encoding: "utf8",
		});
		if (refused.status === 0 || !refused.stderr.includes(says)) {
			throw new Error(
				`piece-remove ${piece} was not refused:\n${refused.stderr}`,
			);
		}
		treeCleanRequire(directory, `the refused piece-remove ${piece}`);
	}
};

const allPieces: Piece[] = [
	"live",
	"ui",
	"cache",
	"redis",
	"queue",
	"analytics",
	"error-tracking",
	"feature-flags",
	"api-reference",
	"mcp",
	"cli",
	"sdk",
];

// The removals of allPieces that all-serve checks, the last ones, so neither case's job runs long.
// all checks the others.
const serveChecked: Piece[] = ["mcp", "cli", "sdk"];

// Every Piece removed in turn; for the all case, reverted and checked.
const allRemoveRun = ({
	directory,
	run,
}: {
	directory: string;
	run: CaseRun;
}): string => {
	const before = head(directory);
	// piece-remove already runs `pnpm check` on the tree it leaves, so a removal here adds no script:
	// a second check on that same tree would prove nothing new.
	// Each removal is checked by one case: all, or all-serve for serveChecked. all-serve also checks the
	// tree once, after all of them.
	// API_ONLY_LOOP limits each removal's Biome check to the files it changed. The loop starts from a
	// clean tree, so a file the removal did not touch was already clean; the case's own check after the
	// revert still runs Biome on the whole tree.
	process.env["API_ONLY_LOOP"] = "1";
	for (const piece of allPieces) {
		const checked = run(serveChecked.includes(piece) ? "all-serve" : "all");
		pieceRemove({ checked, directory, piece, scripts: [] });
	}
	delete process.env["API_ONLY_LOOP"];
	const removed = head(directory);
	if (run("all")) {
		revertTo(directory, before);
		pnpmInheritRun(directory, ["check"]);
		treeCleanRequire(directory, "check after the revert");
		console.log("api-only: every piece removed, then reverted, passes check");
	}
	return removed;
};

// The removed tree, checked, tested in full and built once, then served.
const allServeRun = async ({
	directory,
	files,
	removed,
}: {
	directory: string;
	files: ReturnType<typeof checkoutExport>;
	removed: string;
}) => {
	git(directory, ["reset", "--hard", "--quiet", removed]);
	// git ignores the types check generated after the revert; piece-remove ui deletes them.
	rmSync(join(directory, ".react-router"), { force: true, recursive: true });
	pnpmInheritRun(directory, ["install"]);
	contextAdd({ directory, files, names: invoiceLine });
	// The removed tree is checked, tested in full and built once here, after all its removals.
	pnpmInheritRun(directory, ["check"]);
	pnpmInheritRun(directory, ["test"]);
	pnpmInheritRun(directory, ["build"]);
	await apiServe(directory);
	gitCommitAll(directory, "Add invoice-line");
	console.log("api-only: check, test, build and the served API pass");
};

const main = async () => {
	const directory = resolve(process.argv[2] ?? "");
	const only = process.argv[3];
	if (
		process.argv[2] === undefined ||
		existsSync(directory) ||
		(only !== undefined && !(only in casesOf))
	) {
		throw new Error(
			`usage: node test/render/api-only.ts <new directory> [${Object.keys(casesOf).join("|")}]`,
		);
	}
	const run: CaseRun = (name) => only === undefined || only === name;
	const files = checkoutExport();
	await appPrepare({ directory, files });
	aloneRun({ directory, run });
	if (!run("all") && !run("all-serve")) return;
	if (run("all")) refusalsRequire(directory);
	const removed = allRemoveRun({ directory, run });
	if (!run("all-serve")) return;
	await allServeRun({ directory, files, removed });
};

await main();
