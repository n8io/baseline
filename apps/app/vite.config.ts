import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { reactRouterHonoServer } from "react-router-hono-server/dev";
import { defineConfig, type Plugin } from "vite";
import { errorTrackingSourceMapsOpen } from "./src/error-tracking-source-maps-open.ts";

// One URL per dev instance (the Project, or a linked worktree of it): PORT, failing loudly when it
// is taken, on <instance>.localhost so no two instances share a cookie.
const devUrlPrint: Plugin = {
	name: "dev-url-print",
	configureServer: (server) => {
		const urlsPrint = server.printUrls;
		// mutates: Vite calls printUrls off the server object when it starts
		server.printUrls = () => {
			urlsPrint();
			const open = new URL("http://localhost");
			open.hostname = `${process.env["COMPOSE_PROJECT_NAME"]}.localhost`;
			open.port = process.env["PORT"] ?? "";
			server.config.logger.info(`  ➜  Open:    ${open.href}`);
		};
	},
};

// react-router-hono-server imports the hono/cloudflare-workers, hono/bun and hono/deno adapters for the
// runtimes it also supports; hono 5 no longer exports them, and Vite fails the whole dev server on the
// unresolved imports. This runtime is Node, so an empty module stands in for each and is never called.
const honoRuntimeAdapterStubs = new Set([
	"hono/bun",
	"hono/cloudflare-workers",
	"hono/deno",
]);
const honoRuntimeAdapterStubPrefix = "\0hono-runtime-adapter-stub:";

const honoRuntimeAdapterStub: Plugin = {
	enforce: "pre",
	name: "hono-runtime-adapter-stub",
	resolveId: (id) =>
		honoRuntimeAdapterStubs.has(id)
			? `${honoRuntimeAdapterStubPrefix}${id}`
			: null,
	load: (id) =>
		id.startsWith(honoRuntimeAdapterStubPrefix)
			? "export const createBunWebSocket = undefined; export const upgradeWebSocket = undefined;"
			: null,
};

export default defineConfig({
	plugins: [
		devUrlPrint,
		honoRuntimeAdapterStub,
		reactRouterHonoServer({ serverEntryPoint: "src/server.ts" }),
		reactRouter(),
		tailwindcss(),
		// piece-start: error-tracking
		errorTrackingSourceMapsOpen({
			buildEnv: process.env["BUILD_ENV"],
			release: process.env["APP_RELEASE"] ?? null,
		}),
		// piece-end: error-tracking
	],
	// piece-start: error-tracking
	// The one variable the page gets: the release its Error reports name.
	define: {
		"import.meta.env.APP_RELEASE": JSON.stringify(
			process.env["APP_RELEASE"] ?? "",
		),
	},
	// piece-end: error-tracking
	// Unbundled server: every library stays in node_modules so OpenTelemetry can patch it.
	// Vite bundles linked workspace packages; this keeps every @n8io/ import external too.
	environments: {
		// React and React Router in one file: every page loads both, and they change less often than the app.
		client: {
			build: {
				rollupOptions: {
					output: {
						codeSplitting: {
							groups: [
								{
									name: "react",
									test: /\/node_modules\/(react|react-dom|react-router|scheduler)\//,
								},
							],
						},
					},
				},
			},
		},
		ssr: {
			build: {
				// Set, so no plugin turns it on: the server's source stays out of every upload. An upload warns
				// that the server has no map, which is expected.
				sourcemap: false,
				rollupOptions: {
					external: (id) => id.startsWith("@n8io/"),
				},
			},
		},
	},
	// The dev server finds these late (only the UI components import them) and reloads mid-load.
	optimizeDeps: {
		include: ["class-variance-authority", "cn", "radix-ui"],
	},
	resolve: {
		// One copy of each, even when a linked package resolves its own.
		dedupe: ["hono", "react", "react-dom", "react-router"],
	},
	// src/preload.ts (varlock) sets PORT for `pnpm dev`; `pnpm build` has none and serves nothing.
	server: {
		strictPort: true,
		...(process.env["PORT"] && { port: Number(process.env["PORT"]) }),
	},
});
