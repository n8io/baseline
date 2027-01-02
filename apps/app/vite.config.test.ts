import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";
import { describe, expect, it } from "vitest";
import config from "./vite.config.ts";

// Reads and runs no file of the app, only the installed react-router-hono-server.

const honoServerDist = join(
	import.meta.dirname,
	"node_modules/react-router-hono-server/dist",
);

describe("vite.config", () => {
	it("serves react-router-hono-server's runtime helpers in dev on the installed hono", async () => {
		const helpers = readdirSync(honoServerDist).find(
			(name) => name.startsWith("helpers-") && name.endsWith(".js"),
		);
		// Only the plugin under test: starting all of them took over 5 s on a busy CI runner.
		const server = await createServer({
			configFile: false,
			logLevel: "silent",
			plugins: [
				config.plugins?.find(
					(plugin) =>
						plugin &&
						"name" in plugin &&
						plugin.name === "hono-runtime-adapter-stub",
				),
			],
			root: import.meta.dirname,
			server: { hmr: false, middlewareMode: true, watch: null },
		});
		try {
			const result = await server.environments.ssr.transformRequest(
				`/@fs${join(honoServerDist, `${helpers}`)}`,
			);

			expect(result?.code).toContain("createWebSocket");
		} finally {
			await server.close();
		}
	});

	it("writes no source map for the server, so the error tracker is sent the page's only", () => {
		expect(config.environments?.["ssr"]?.build?.sourcemap).toBe(false);
	});
});
