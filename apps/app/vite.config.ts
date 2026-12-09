import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { reactRouterHonoServer } from "react-router-hono-server/dev";
import { defineConfig, type Plugin } from "vite";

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

export default defineConfig({
	plugins: [
		devUrlPrint,
		reactRouterHonoServer({ serverEntryPoint: "src/server.ts" }),
		reactRouter(),
		tailwindcss(),
	],
	// Unbundled server: every library stays in node_modules so OpenTelemetry can patch it.
	// Vite bundles linked workspace packages; this keeps every @n8io/ import external too.
	environments: {
		ssr: {
			build: {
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
