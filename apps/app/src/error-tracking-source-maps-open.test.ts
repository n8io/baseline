import { mkdtempDisposableSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import {
	errorTrackingSourceMapsOpen,
	errorTrackingSourceMapsOpenReleaseCreate,
} from "./error-tracking-source-maps-open.ts";

// Reads and runs no file of the app, only the plugin on a page script of its own.

describe("errorTrackingSourceMapsOpen", () => {
	it("adds the upload to a build that has a token", () => {
		const plugins = errorTrackingSourceMapsOpen({
			buildEnv: "SENTRY_AUTH_TOKEN=token\nSENTRY_ORG=org\nSENTRY_PROJECT=app",
		});
		expect(plugins).toContainEqual(
			expect.objectContaining({ name: "sentry-vite-plugin" }),
		);
	});

	it.each([undefined, "", "OTHER=value"])(
		"adds nothing when the build's variables are %j",
		(buildEnv) => {
			expect(errorTrackingSourceMapsOpen({ buildEnv })).toBeNull();
		},
	);

	// Only a build with a token runs the plugin's upload, so CI's own builds never do. A dependency moved under
	// the plugin can break it: glob 15 did, and the first to fail was a deploy.
	it("finishes a build with a token when the upload fails, and leaves no source map", async () => {
		using directory = mkdtempDisposableSync(join(tmpdir(), "source-maps-"));
		writeFileSync(
			join(directory.path, "entry.js"),
			"console.log(document.title);\n",
		);
		const plugins = errorTrackingSourceMapsOpen({
			buildEnv:
				"SENTRY_AUTH_TOKEN=token\nSENTRY_ORG=org\nSENTRY_PROJECT=app\nSENTRY_URL=http://127.0.0.1:9",
		});

		await build({
			build: { rollupOptions: { input: join(directory.path, "entry.js") } },
			configFile: false,
			logLevel: "silent",
			plugins: [plugins],
			root: directory.path,
		});

		const written = readdirSync(join(directory.path, "dist"), {
			recursive: true,
		}).map(String);
		expect(written.some((path) => path.endsWith(".js"))).toBe(true);
		expect(written.filter((path) => path.endsWith(".map"))).toEqual([]);
	}, 30_000);
});

describe("errorTrackingSourceMapsOpenReleaseCreate", () => {
	it("uploads the source maps under the build's release", () => {
		expect(errorTrackingSourceMapsOpenReleaseCreate("0f1e2d3c")).toEqual({
			create: true,
			finalize: false,
			inject: false,
			name: "0f1e2d3c",
			setCommits: false,
		});
	});

	it.each([undefined, null, ""])(
		"creates no release when the build's release is %j",
		(name) => {
			expect(errorTrackingSourceMapsOpenReleaseCreate(name)).toEqual({
				create: false,
				finalize: false,
				inject: false,
				setCommits: false,
			});
		},
	);
});
