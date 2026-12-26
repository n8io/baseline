import {
	appendFileSync,
	chmodSync,
	cpSync,
	type DisposableTempDir,
	existsSync,
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { pieceFilesRemove, piecesRemoveFromTree } from "./pieces-files.ts";
import { pieceMarkersProblems } from "./pieces-markers.ts";
import { type Piece, pieceIsKnown, pieceNames } from "./pieces-names.ts";
import { filesNamedIn, pieceRemove } from "./pieces-run.ts";
import { pieceSettingsRead } from "./pieces-settings.ts";
import { pieceRemoveRefusal, pieceUsage } from "./pieces-usage.ts";
import { gitRun } from "./process-run.ts";

// Reads and runs no file of the app, only its imports and a temporary folder.

// Built, never written out, so a removal run over this file finds no block in it.
const marker = ({
	comment = "//",
	edge,
	piece,
}: {
	comment?: string;
	edge: "end" | "start";
	piece: string;
}) => `${comment} piece-${edge}: ${piece}`;
const block = ({
	body,
	comment = "//",
	piece,
}: {
	body: string;
	comment?: string;
	piece: string;
}) =>
	[
		marker({ comment, edge: "start", piece }),
		body,
		marker({ comment, edge: "end", piece }),
	].join("\n");

const manifest = {
	dependencies: {
		"@n8io/baseline-cache": "^1.0.0",
		"@n8io/baseline-live": "^1.0.0",
		"@n8io/baseline-queue": "^1.0.0",
		"@n8io/baseline-redis": "^1.0.0",
		react: "^19.0.0",
		"react-router": "^7.0.0",
	},
	imports: { "#env": "./src/env.ts", "#ui/*": "./src/ui/*" },
	scripts: {
		build: "react-router build",
		check: "node scripts/check.ts",
		dev: "docker compose up -d --wait && (varlock run -- sh -c 'HEALTH_PORT=$((HEALTH_PORT + 1)) exec node --watch --import ./src/preload.ts src/worker.ts' & node --import ./src/preload.ts --conditions=development ./node_modules/@react-router/dev/bin.cjs dev)",
	},
};

const projectFiles: Record<string, string> = {
	".env.schema": [
		"# where the cache lives",
		"CACHE_URL=",
		"PORT=3000",
		"# schedule overrides: a cron string or off",
		"# @sensitive=false @required=false",
		"SCHEDULE_INVOICE_STALE_ARCHIVE=",
		"# wiring: schedules",
		"# OpenPanel client ID",
		"# @required=false",
		"OPENPANEL_CLIENT_ID=",
		"# OpenPanel client secret",
		"# @required=false",
		"OPENPANEL_CLIENT_SECRET=",
		"# API URL of a self-hosted OpenPanel",
		"# @required=false",
		"OPENPANEL_API_URL=",
		"# Sentry project DSN",
		"# @type=url @required=false",
		"SENTRY_DSN=",
		"",
	].join("\n"),
	".env.production": "PORT=3000\nOPENPANEL_CLIENT_ID=infisical()\n",
	".env.test": "CACHE_URL=memory://\nPORT=3000\n",
	"biome.json": `${JSON.stringify({ css: {}, files: { includes: ["**", "!.react-router"] } }, null, "\t")}\n`,
	"compose.yaml": `services:\n${block({ body: "  redis:\n    image: redis", comment: "#", piece: "redis" })}\n  postgres:\n    image: postgres\n`,
	"docs/agents/pieces.md": `${block({ body: "Kept: docs are left alone.", piece: "live" })}\n`,
	"package.json": `${JSON.stringify(manifest, null, "\t")}\n`,
	"public/favicon.ico": "icon",
	"src/contexts/invoice/adapters/inbound/invoice-live-routes.test.ts": "test\n",
	"src/contexts/invoice/adapters/inbound/invoice-live-routes.ts": "live\n",
	"src/analytics-open.ts": "analytics\n",
	"src/api-reference.ts": "api reference\n",
	"src/api-reference.test.ts": "api reference\n",
	"test/integration/api-reference.test.ts": "api reference\n",
	"src/error-tracking-open.ts": "error tracking\n",
	"src/contexts/invoice/adapters/inbound/invoice-schedule.ts": "schedule\n",
	"src/contexts/invoice/adapters/outbound/invoice-cache.ts": "cache\n",
	"src/contexts/invoice/adapters/outbound/invoice-cache.test.ts": "cache\n",
	"src/contexts/invoice/adapters/outbound/invoice-cached.ts": "cache\n",
	"src/contexts/invoice/application/invoice-use-cases-cache.test.ts": "cache\n",
	"src/cache-store-open.ts": "cache\n",
	"src/ui/query-cache.ts": "ui\n",
	"src/contexts/invoice/adapters/outbound/invoice-transaction.postgres.test.ts":
		"events\n",
	"src/contexts/invoice/adapters/outbound/invoice-transaction.postgres.ts":
		"transaction\n",
	"src/contexts/invoice/application/invoice-use-cases-analytics.test.ts":
		"test\n",
	"src/redis-open.ts": "redis\n",
	"src/server.ts": [
		'import { Hono } from "hono";',
		"",
		"export const app = new Hono();",
		block({ body: 'app.route("/live", liveRoutes);', piece: "live" }),
		block({ body: "\tcache: redisClient,", piece: "cache" }),
		block({ body: "\tanalytics: analyticsOpen(),", piece: "analytics" }),
		block({ body: "errorTrackingOpen();", piece: "error-tracking" }),
		block({ body: 'app.route("/api/v1/docs", docs);', piece: "api-reference" }),
		"",
	].join("\n"),
	"src/ui/routes/home.tsx": "home\n",
	"src/worker.ts": "worker\n",
	"vite.config.ts": "react router\n",
};

const commit = (directory: string, message: string) => {
	gitRun(directory, ["add", "-A"]);
	gitRun(directory, [
		"-c",
		"user.name=t",
		"-c",
		"user.email=t@t",
		"commit",
		"--quiet",
		"-m",
		message,
	]);
};

const filesWrite = (directory: string, files: Record<string, string>) => {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(directory, path)), { recursive: true });
		writeFileSync(join(directory, path), text);
	}
};

// The committed project is built once for the file, so each test copies it instead of spawning
// several git processes of its own; the spawns are what a slow runner multiplies past the timeout.
const base = mkdtempDisposableSync(join(tmpdir(), "piece-base-"));

beforeAll(() => {
	// Generated, and ignored by git.
	mkdirSync(join(base.path, ".react-router/types"), { recursive: true });
	filesWrite(base.path, { ".gitignore": ".react-router/\n", ...projectFiles });
	gitRun(base.path, ["init", "--quiet"]);
	// Newer git runs auto maintenance detached after a commit, writing and removing files under
	// .git/objects while a test copies the base (ENOENT in cpSync); the copies inherit this too.
	appendFileSync(
		join(base.path, ".git/config"),
		"[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n",
	);
	commit(base.path, "Create");
});

afterAll(() => base[Symbol.dispose]());

// A copy of the committed project; `extra` files are committed on top, and no `extra` spawns no git at all.
const projectCreate = (
	extra: Record<string, string> = {},
): DisposableTempDir => {
	const folder = mkdtempDisposableSync(join(tmpdir(), "piece-remove-"));
	cpSync(base.path, folder.path, { recursive: true });
	if (Object.keys(extra).length > 0) {
		filesWrite(folder.path, extra);
		commit(folder.path, "Extra");
	}
	return folder;
};

const read = (directory: string, path: string) =>
	readFileSync(join(directory, path), "utf8");

const manifestWrite = (
	directory: string,
	dependencies: Record<string, string>,
) => {
	writeFileSync(
		join(directory, "package.json"),
		JSON.stringify({ ...manifest, dependencies }),
	);
	gitRun(directory, [
		"-c",
		"user.name=t",
		"-c",
		"user.email=t@t",
		"commit",
		"-qam",
		"Remove",
	]);
};

describe("pieceRemoveRefusal", () => {
	it("lists every Piece in the usage and knows each by name", () => {
		expect(pieceUsage).toBe(
			`Usage: pnpm piece-remove <${pieceNames.join("|")}>\n\n  -h, --help  this help`,
		);
		expect(pieceNames.every(pieceIsKnown)).toBe(true);
		expect(pieceIsKnown("pages")).toBe(false);
	});

	it("refuses a .template.json whose pieceFiles is wrong, and says why", () => {
		using folder = projectCreate({
			".template.json": JSON.stringify({ pieceFiles: { pages: ["test/ui"] } }),
		});
		expect(pieceRemoveRefusal(folder.path, "ui")).toBe(
			`pieceFiles in .template.json names pages, which is no Piece; Pieces are ${pieceNames.join(", ")}`,
		);
	});

	it("refuses a tree with uncommitted changes", () => {
		using folder = projectCreate();
		const directory = folder.path;
		writeFileSync(join(directory, "notes.txt"), "draft");
		expect(pieceRemoveRefusal(directory, "live")).toMatch(/^Commit or stash/);
	});

	it("refuses redis until the cache and live updates are gone", () => {
		using folder = projectCreate();
		const directory = folder.path;
		expect(pieceRemoveRefusal(directory, "redis")).toBe(
			"Remove the cache and live updates first: both run on Redis.",
		);
		const { "@n8io/baseline-cache": _, ...withoutCache } =
			manifest.dependencies;
		manifestWrite(directory, withoutCache);
		expect(pieceRemoveRefusal(directory, "redis")).toContain("first");
		const { "@n8io/baseline-live": __, ...withoutBoth } = withoutCache;
		manifestWrite(directory, withoutBoth);
		expect(pieceRemoveRefusal(directory, "redis")).toBeUndefined();
	});

	it("refuses the queue until the cache and live updates are gone, then while an Event handler is left, but not for a test that uses one", () => {
		const { "@n8io/baseline-cache": _, ...withoutCache } =
			manifest.dependencies;
		const { "@n8io/baseline-live": __, ...withoutBoth } = withoutCache;
		const consumerTest = {
			"src/contexts/invoice/adapters/outbound/invoice-events.test.ts":
				"queueConsumerCreate\n",
		};
		using withBoth = projectCreate(consumerTest);
		expect(pieceRemoveRefusal(withBoth.path, "queue")).toBe(
			"Remove the cache and live updates first: they follow each change through its Events.",
		);
		manifestWrite(withBoth.path, withoutCache);
		expect(pieceRemoveRefusal(withBoth.path, "queue")).toContain("first");
		manifestWrite(withBoth.path, withoutBoth);
		expect(pieceRemoveRefusal(withBoth.path, "queue")).toBeUndefined();
		const consumer = {
			"src/contexts/invoice/adapters/inbound/invoice-archive-handler.ts":
				"queueConsumerCreate({})\n",
		};
		using withConsumer = projectCreate(consumer);
		manifestWrite(withConsumer.path, withoutBoth);
		expect(pieceRemoveRefusal(withConsumer.path, "queue")).toBe(
			"Remove your Event handlers first: they run only in the Worker.",
		);
	});
});

describe("pieceSettingsRead", () => {
	const settings = (template: unknown) => {
		using folder = mkdtempDisposableSync(join(tmpdir(), "piece-settings-"));
		writeFileSync(
			join(folder.path, ".template.json"),
			typeof template === "string" ? template : JSON.stringify(template),
		);
		return pieceSettingsRead(folder.path);
	};

	it("reads the Project's piece paths and kept pieces, and none without .template.json", () => {
		expect(
			settings({ pieceFiles: { ui: ["test/ui"] }, piecesKept: ["live"] }),
		).toEqual({ files: { ui: ["test/ui"] }, kept: ["live"] });
		using folder = mkdtempDisposableSync(join(tmpdir(), "piece-settings-"));
		expect(pieceSettingsRead(folder.path)).toEqual({ files: {}, kept: [] });
	});

	it("fails on an unknown piece", () => {
		expect(() => settings({ piecesKept: ["pages"] })).toThrow(
			/piecesKept in \.template\.json names pages, which is no Piece/,
		);
		expect(() => settings({ pieceFiles: { pages: [] } })).toThrow(
			/pieceFiles in \.template\.json names pages, which is no Piece/,
		);
		expect(() => settings({ pieceFiles: { constructor: [] } })).toThrow(
			/names constructor, which is no Piece/,
		);
	});

	it("fails on a path outside the Project", () => {
		for (const path of ["/etc", "../other", "test/../..", ".", "./"]) {
			expect(() => settings({ pieceFiles: { ui: [path] } })).toThrow(
				`pieceFiles.ui in .template.json names ${path}, which is not a path inside the Project`,
			);
		}
	});

	it("fails on a value of the wrong shape", () => {
		expect(() => settings({ pieceFiles: ["test/ui"] })).toThrow(
			/must map a piece to its paths/,
		);
		expect(() => settings({ pieceFiles: { ui: "test/ui" } })).toThrow(
			"pieceFiles.ui in .template.json must be a list of paths",
		);
		expect(() => settings({ piecesKept: "live" })).toThrow(
			/must be a list of Piece names/,
		);
		expect(() => settings("{ release: 1 }")).toThrow(
			/^\.template\.json is not valid JSON: /,
		);
		expect(() => settings("null")).toThrow(
			".template.json must hold an object",
		);
	});
});

describe("pieceFilesRemove", () => {
	it("deletes the paths .template.json lists for the piece, and only for it", () => {
		using folder = projectCreate({
			".template.json": JSON.stringify({
				pieceFiles: {
					analytics: ["test/integration/observability-analytics.test.ts"],
					ui: ["test/ui"],
				},
			}),
			"test/integration/observability-analytics.test.ts": "analytics\n",
			"test/ui/home.test.ts": "ui\n",
		});
		const directory = folder.path;
		pieceFilesRemove(directory, "ui");
		expect(existsSync(join(directory, "test/ui"))).toBe(false);
		expect(
			existsSync(
				join(directory, "test/integration/observability-analytics.test.ts"),
			),
		).toBe(true);
	});

	it("deletes live's files and blocks and leaves Markdown alone", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "live");
		expect(
			existsSync(
				join(
					directory,
					"src/contexts/invoice/adapters/inbound/invoice-live-routes.ts",
				),
			),
		).toBe(false);
		expect(
			existsSync(
				join(
					directory,
					"src/contexts/invoice/adapters/inbound/invoice-live-routes.test.ts",
				),
			),
		).toBe(false);
		expect(read(directory, "src/server.ts")).not.toContain("liveRoutes");
		expect(read(directory, "src/server.ts")).toContain("cache: redisClient");
		expect(read(directory, "docs/agents/pieces.md")).toContain(
			marker({ edge: "start", piece: "live" }),
		);
	});

	it("deletes the cache's adapters only", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "cache");
		const outbound = join(directory, "src/contexts/invoice/adapters/outbound");
		expect(existsSync(join(outbound, "invoice-cache.ts"))).toBe(false);
		expect(existsSync(join(outbound, "invoice-cache.test.ts"))).toBe(false);
		expect(existsSync(join(outbound, "invoice-cached.ts"))).toBe(false);
		expect(
			existsSync(
				join(
					directory,
					"src/contexts/invoice/application/invoice-use-cases-cache.test.ts",
				),
			),
		).toBe(false);
		expect(existsSync(join(directory, "src/cache-store-open.ts"))).toBe(false);
		// Only a context's cache files go, not every file named like one.
		expect(existsSync(join(directory, "src/ui/query-cache.ts"))).toBe(true);
		expect(existsSync(join(outbound, "invoice-transaction.postgres.ts"))).toBe(
			true,
		);
		expect(read(directory, "src/server.ts")).not.toContain("redisClient");
	});

	it("drops CACHE_URL from the env files with redis, and its compose service", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "redis");
		expect(read(directory, ".env.schema")).toBe(
			projectFiles[".env.schema"]?.replace(
				"# where the cache lives\nCACHE_URL=\n",
				"",
			),
		);
		expect(read(directory, ".env.test")).toBe("PORT=3000\n");
		expect(read(directory, "compose.yaml")).toBe(
			"services:\n  postgres:\n    image: postgres\n",
		);
		expect(existsSync(join(directory, "src/redis-open.ts"))).toBe(false);
	});

	it("drops analytics, its test and the OPENPANEL_ settings with the analytics piece", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "analytics");
		expect(existsSync(join(directory, "src/analytics-open.ts"))).toBe(false);
		expect(
			existsSync(
				join(
					directory,
					"src/contexts/invoice/application/invoice-use-cases-analytics.test.ts",
				),
			),
		).toBe(false);
		expect(read(directory, "src/server.ts")).not.toContain("analyticsOpen");
		expect(read(directory, ".env.schema")).toBe(
			projectFiles[".env.schema"]?.replace(
				"# OpenPanel client ID\n# @required=false\nOPENPANEL_CLIENT_ID=\n# OpenPanel client secret\n# @required=false\nOPENPANEL_CLIENT_SECRET=\n# API URL of a self-hosted OpenPanel\n# @required=false\nOPENPANEL_API_URL=\n",
				"",
			),
		);
		expect(read(directory, ".env.production")).toBe("PORT=3000\n");
	});

	it("drops error tracking and SENTRY_DSN with the error-tracking piece", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "error-tracking");
		expect(existsSync(join(directory, "src/error-tracking-open.ts"))).toBe(
			false,
		);
		expect(read(directory, "src/server.ts")).not.toContain("errorTrackingOpen");
		expect(read(directory, ".env.schema")).toBe(
			projectFiles[".env.schema"]?.replace(
				"# Sentry project DSN\n# @type=url @required=false\nSENTRY_DSN=\n",
				"",
			),
		);
	});

	it.each([
		["analytics", "OPENPANEL_CLIENT_ID"],
		["error-tracking", "SENTRY_DSN"],
		["feature-flags", "LAUNCHDARKLY_SDK_KEY"],
	] as const)(
		"drops the lines a Project added to its env files with the %s piece",
		(piece, name) => {
			using folder = projectCreate();
			const directory = folder.path;
			for (const env of ["development", "production", "test"]) {
				const path = join(directory, `.env.${env}`);
				writeFileSync(path, `PORT=3000\n${name}=value\nLOG_LEVEL=info\n`);
			}
			pieceFilesRemove(directory, piece);
			for (const env of ["development", "production", "test"]) {
				expect(read(directory, `.env.${env}`), env).toBe(
					"PORT=3000\nLOG_LEVEL=info\n",
				);
			}
		},
	);

	it("drops the API reference page, its tests and its server.ts block", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "api-reference");
		for (const path of [
			"src/api-reference.ts",
			"src/api-reference.test.ts",
			"test/integration/api-reference.test.ts",
		]) {
			expect(existsSync(join(directory, path)), path).toBe(false);
		}
		expect(read(directory, "src/server.ts")).not.toContain("/api/v1/docs");
		expect(read(directory, "src/server.ts")).toContain("errorTrackingOpen");
	});

	it("drops the Worker, its schedules and their overrides with the queue", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "queue");
		expect(existsSync(join(directory, "src/worker.ts"))).toBe(false);
		const context = join(directory, "src/contexts/invoice");
		expect(
			existsSync(join(context, "adapters/inbound/invoice-schedule.ts")),
		).toBe(false);
		expect(
			existsSync(
				join(context, "adapters/outbound/invoice-transaction.postgres.test.ts"),
			),
		).toBe(false);
		expect(
			existsSync(
				join(context, "adapters/outbound/invoice-transaction.postgres.ts"),
			),
		).toBe(true);
		expect(read(directory, ".env.schema")).not.toContain("SCHEDULE_");
		expect(read(directory, ".env.schema")).not.toContain("wiring: schedules");
		const dev = (JSON.parse(read(directory, "package.json")) as typeof manifest)
			.scripts.dev;
		expect(dev).toBe(
			"docker compose up -d --wait && node --import ./src/preload.ts --conditions=development ./node_modules/@react-router/dev/bin.cjs dev",
		);
	});

	it("drops a removed piece's packages from dependencies-allowed.json in a rendered tree", () => {
		// A rendered tree has no .git, which piecesRemoveFromTree would walk.
		using folder = mkdtempDisposableSync(join(tmpdir(), "piece-tree-"));
		for (const [path, text] of Object.entries({
			"dependencies-allowed.json": `${JSON.stringify({ react: "ui", "swagger-ui-dist": "docs", zod: "schemas" }, null, "\t")}\n`,
			"package.json": `${JSON.stringify(manifest, null, "\t")}\n`,
		})) {
			writeFileSync(join(folder.path, path), text);
		}
		piecesRemoveFromTree(folder.path, ["api-reference", "ui"]);
		expect(
			JSON.parse(read(folder.path, "dependencies-allowed.json")) as object,
		).toEqual({ "@hono/node-server": "serves Hono on Node", zod: "schemas" });
	});

	it("turns the ui-less server into one that serves itself, once", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "ui");
		pieceFilesRemove(directory, "ui");
		for (const path of [
			".react-router",
			"src/ui",
			"public",
			"react-router.config.ts",
		]) {
			expect(existsSync(join(directory, path))).toBe(false);
		}
		const server = read(directory, "src/server.ts");
		expect(
			server.startsWith('import { serve } from "@hono/node-server";\n'),
		).toBe(true);
		expect(server.match(/serverServe\(serve\(/g)).toHaveLength(1);
		expect(read(directory, "vite.config.ts")).toContain('ssr: "src/server.ts"');
		expect(JSON.parse(read(directory, "biome.json"))).toEqual({
			files: { includes: ["**"] },
		});
		const edited = JSON.parse(
			read(directory, "package.json"),
		) as typeof manifest;
		expect(edited.imports).toEqual({ "#env": "./src/env.ts" });
		expect(edited.scripts.build).toBe("vite build");
		expect(edited.scripts.dev).toContain(
			"node --watch --import ./src/preload.ts src/server.ts)",
		);
	});

	it("leaves a formatted ui-less server unchanged when ui is removed again", () => {
		using folder = projectCreate();
		const directory = folder.path;
		pieceFilesRemove(directory, "ui");
		// Biome's format, which pnpm piece-remove runs after the first removal, wraps the call.
		const file = join(directory, "src/server.ts");
		writeFileSync(
			file,
			read(directory, "src/server.ts").replace(
				"serverServe(serve(",
				"serverServe(\n\t\t\tserve(",
			),
		);
		const formatted = read(directory, "src/server.ts");
		pieceFilesRemove(directory, "ui");

		expect(read(directory, "src/server.ts")).toBe(formatted);
	});

	it("fails when a block has no end", () => {
		using folder = projectCreate({
			"src/env.ts": `${marker({ edge: "start", piece: "cache" })}\nconst a = 1;\n`,
		});
		const directory = folder.path;
		expect(() => pieceFilesRemove(directory, "cache")).toThrow(
			"piece markers in src/env.ts do not balance: line 1: piece-start: cache has no piece-end",
		);
	});

	it("deletes a test file whose tests were all in the piece's blocks", () => {
		using folder = projectCreate({
			"test/integration/both.test.ts": [
				'import { it } from "vitest";',
				block({ body: 'it("sends", () => {});', piece: "analytics" }),
				block({ body: 'it("reports", () => {});', piece: "error-tracking" }),
				"",
			].join("\n"),
			"test/integration/some.test.ts": [
				block({ body: 'it("sends", () => {});', piece: "analytics" }),
				'it("stays", () => {});',
				"",
			].join("\n"),
		});
		const directory = folder.path;
		pieceFilesRemove(directory, "analytics");
		expect(existsSync(join(directory, "test/integration/both.test.ts"))).toBe(
			true,
		);
		pieceFilesRemove(directory, "error-tracking");
		expect(existsSync(join(directory, "test/integration/both.test.ts"))).toBe(
			false,
		);
		expect(read(directory, "test/integration/some.test.ts")).toBe(
			'it("stays", () => {});\n',
		);
	});

	it("does not count a regex .test( call or a comment as a test", () => {
		using folder = projectCreate({
			"test/integration/helper.test.ts": [
				block({ body: 'it("sends", () => {});', piece: "analytics" }),
				'// it("commented")',
				"export const ok = (text: string) => /a/.test(text);",
				"",
			].join("\n"),
		});
		const directory = folder.path;
		pieceFilesRemove(directory, "analytics");
		expect(existsSync(join(directory, "test/integration/helper.test.ts"))).toBe(
			false,
		);
	});

	it("drops REDIS_HOST_PORT with redis", () => {
		using folder = projectCreate({
			".env.schema":
				"# @type=port @sensitive=false\nREDIS_HOST_PORT=6379\nPORT=3000\n",
		});
		const directory = folder.path;
		pieceFilesRemove(directory, "redis");
		expect(read(directory, ".env.schema")).toBe("PORT=3000\n");
	});
});

describe("pieceMarkersProblems", () => {
	const lines = (...found: string[]) => `${found.join("\n")}\n`;
	const start = (piece: string) => marker({ edge: "start", piece });
	const end = (piece: string) => marker({ edge: "end", piece });

	it("accepts blocks that follow each other and blocks of other pieces nested inside", () => {
		expect(
			pieceMarkersProblems(
				lines(
					start("queue"),
					start("redis"),
					end("redis"),
					end("queue"),
					start("redis"),
					end("redis"),
				),
			),
		).toEqual([]);
	});

	it("names a start without an end and an end without a start", () => {
		expect(pieceMarkersProblems(lines(start("live"), "code"))).toEqual([
			"line 1: piece-start: live has no piece-end",
		]);
		expect(pieceMarkersProblems(lines("code", end("live")))).toEqual([
			"line 2: piece-end: live has no piece-start",
		]);
	});

	it("names blocks that cross, as Biome sorting makes them", () => {
		expect(
			pieceMarkersProblems(
				lines(start("live"), start("queue"), end("live"), end("queue")),
			),
		).toEqual([
			"line 3: piece-end: live closes it while queue is still open (blocks cross)",
		]);
	});

	it("names a block inside a block of the same piece", () => {
		expect(
			pieceMarkersProblems(
				lines(start("live"), start("live"), end("live"), end("live")),
			),
		).toEqual(["line 2: piece-start: live inside another live block"]);
	});
});

describe("pieceRemove", () => {
	const pathBefore = process.env["PATH"];
	afterEach(() => {
		process.env["PATH"] = pathBefore;
		delete process.env["FAKE_PNPM_FAIL"];
		delete process.env["FAKE_PNPM_CHECK"];
		delete process.env["FAKE_PNPM_LOG"];
	});

	// A `pnpm` first on PATH that fails the one command named by FAKE_PNPM_FAIL (a registry
	// error) and succeeds at every other, so no network is needed. FAKE_PNPM_CHECK names a script
	// that `pnpm check` runs in place of succeeding, so a check can fail without a real pnpm.
	// FAKE_PNPM_LOG names a file that gets one line for each command.
	const pnpmFake = () => {
		const folder = mkdtempDisposableSync(join(tmpdir(), "fake-pnpm-"));
		const bin = folder.path;
		const file = join(bin, "pnpm");
		writeFileSync(
			file,
			'#!/bin/sh\nif [ -n "$FAKE_PNPM_LOG" ]; then echo "$*" >> "$FAKE_PNPM_LOG"; fi\nif [ "$1" = "$FAKE_PNPM_FAIL" ]; then echo "ERR_PNPM_FETCH_404 from the registry"; exit 1; fi\nif [ "$1" = "check" ] && [ -n "$FAKE_PNPM_CHECK" ]; then exec node "$FAKE_PNPM_CHECK"; fi\nexit 0\n',
		);
		chmodSync(file, 0o755);
		process.env["PATH"] = `${bin}:${pathBefore ?? ""}`;
		return folder;
	};

	it("filesNamedIn reads the paths Biome and tsc name once each", () => {
		expect(
			filesNamedIn(
				"src/a.ts(3,1): error TS2304\n./src/contexts/x/y.tsx:4:2 lint/foo\nsrc/a.ts:9:1 again",
			),
		).toEqual(["src/a.ts", "src/contexts/x/y.tsx"]);
	});

	it("undoes a removal whose check fails and names the file that used the piece outside its markers", () => {
		using folder = projectCreate({
			".gitignore": ".react-router/\nnode_modules/\n",
			"check.mjs": [
				'import { existsSync, readFileSync } from "node:fs";',
				'const file = "src/uses-live.ts";',
				'if (!existsSync("src/live-hub-open.ts") && readFileSync(file, "utf8").includes("liveHub")) {',
				'\tconsole.log(file + "(1,1): error TS2304: Cannot find name liveHub");',
				"\tprocess.exit(1);",
				"}",
				"",
			].join("\n"),
			"package.json": `${JSON.stringify({ name: "fixture", scripts: { check: "node check.mjs" } }, null, "\t")}\n`,
			"src/live-hub-open.ts": "live\n",
			"src/uses-live.ts": "export const x = liveHub;\n",
		});
		const directory = folder.path;
		using _fake = pnpmFake();
		process.env["FAKE_PNPM_CHECK"] = "check.mjs";
		const failed = pieceRemove(directory, "live");
		expect(failed?.files).toEqual(["src/uses-live.ts"]);
		expect(gitRun(directory, ["status", "--porcelain"])).toBe("");
		expect(existsSync(join(directory, "src/live-hub-open.ts"))).toBe(true);
	});

	it("keeps the removal when the check passes", () => {
		using folder = projectCreate({
			"package.json": `${JSON.stringify({ name: "fixture", scripts: { check: "node -e 0" } }, null, "\t")}\n`,
		});
		const directory = folder.path;
		expect(pieceRemove(directory, "live")).toBeUndefined();
		expect(existsSync(join(directory, "src/live-hub-open.ts"))).toBe(false);
	});

	it("formats only the files the removal changed", () => {
		using folder = projectCreate({
			"package.json": `${JSON.stringify({ name: "fixture" }, null, "\t")}\n`,
			"src/live-hub-open.ts": "live\n",
			"src/server.ts":
				"// piece-start: live\nliveHubOpen();\n// piece-end: live\nserve();\n",
			"src/untouched.ts": "export const x = 1;\n",
		});
		using logs = mkdtempDisposableSync(join(tmpdir(), "fake-pnpm-log-"));
		using _fake = pnpmFake();
		const log = join(logs.path, "log");
		process.env["FAKE_PNPM_LOG"] = log;
		expect(pieceRemove(folder.path, "live")).toBeUndefined();
		const format = readFileSync(log, "utf8")
			.split("\n")
			.find((line) => line.startsWith("exec biome check"));
		expect(format).toContain(" src/server.ts");
		expect(format).not.toContain("src/untouched.ts");
		expect(format).not.toContain("src/live-hub-open.ts");
	});

	describe("when the package manager fails", () => {
		it.each<[Piece, string]>([
			["live", "remove"],
			["ui", "add"],
		])(
			"reports a failed pnpm %s %s as the package manager's, not the piece's, and undoes the removal",
			(piece, command) => {
				using folder = projectCreate({
					"package.json": `${JSON.stringify({ dependencies: { "@n8io/baseline-live": "^1.0.0", "react-router": "^7.0.0" }, name: "fixture", scripts: { check: "node -e 0" } }, null, "\t")}\n`,
				});
				using _fake = pnpmFake();
				process.env["FAKE_PNPM_FAIL"] = command;
				const failed = pieceRemove(folder.path, piece);
				expect(failed?.packageManager).toBe(`pnpm ${command}`);
				expect(failed?.files).toEqual([]);
				expect(failed?.output).toContain("ERR_PNPM_FETCH_404");
				expect(gitRun(folder.path, ["status", "--porcelain"])).toBe("");
			},
		);

		it("drops the piece's packages from dependencies-allowed.json and lists @hono/node-server once ui is gone", () => {
			using folder = projectCreate({
				"dependencies-allowed.json": `${JSON.stringify({ react: "ui", "react-router": "ui", zod: "schemas" }, null, "\t")}\n`,
				"package.json": `${JSON.stringify({ dependencies: { react: "^19.0.0", "react-router": "^7.0.0", zod: "^4.0.0" }, name: "fixture", scripts: { check: "node -e 0" } }, null, "\t")}\n`,
			});
			using _fake = pnpmFake();
			expect(pieceRemove(folder.path, "ui")).toBeUndefined();
			expect(
				Object.keys(
					JSON.parse(read(folder.path, "dependencies-allowed.json")) as object,
				),
			).toEqual(["@hono/node-server", "zod"]);
		});

		it("still blames the piece when only the check fails", () => {
			using folder = projectCreate({
				"package.json": `${JSON.stringify({ dependencies: { "@n8io/baseline-live": "^1.0.0" }, name: "fixture", scripts: { check: "node -e 0" } }, null, "\t")}\n`,
			});
			using _fake = pnpmFake();
			process.env["FAKE_PNPM_FAIL"] = "check";
			const failed = pieceRemove(folder.path, "live");
			expect(failed).toBeDefined();
			expect(failed?.packageManager).toBeUndefined();
		});
	});
});
