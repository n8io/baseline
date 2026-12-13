// Needs Flipt: `pnpm test:integration` starts the one in compose.yaml (scripts/services-up.ts; CI starts
// it under varlock; INTEGRATION_FLIPT_URL names another one, global-setup.ts provides the address). The flag it makes is overwritten on every
// run, so a run leaves nothing a later one reads.
import { readFileSync } from "node:fs";
import { httpErrorHandle, httpRouterCreate } from "@n8io/baseline-http";
import { beforeAll, describe, expect, it } from "vitest";
import { integrationFliptFlagSet } from "../test/integration/integration-flipt-flag-set.ts";
import { integrationFliptUrl } from "../test/integration/integration-flipt-url.ts";
import { featureFlagsForActor } from "./feature-flags-for-actor.ts";
import {
	featureFlagsOpen,
	featureFlagsOpenSettingsGet,
} from "./feature-flags-open.ts";
import { featureFlagsProxyRoutesCreate } from "./feature-flags-proxy-routes.ts";
import { flagDefs } from "./flags.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

// The dev tokens deploy/flipt/default.yml commits.
const url = integrationFliptUrl;
const env = {
	FLIPT_BROWSER_TOKEN: "dev-flipt-token-browser",
	FLIPT_TOKEN: "dev-flipt-token-server",
	FLIPT_URL: url,
};
const steps: ShutdownSteps = { intakes: [], resources: [] };
const actor = { id: "a1", kind: "user", scopes: [] } as const;
const flagKey = flagDefs.exampleFlag.key;
const flagSet = (init: { enabled: boolean }) =>
	integrationFliptFlagSet({ ...init, key: flagKey });

beforeAll(async () => {
	await flagSet({ enabled: true });
});

describe("featureFlagsOpen against Flipt", () => {
	it("evaluates a flag Flipt holds, then reads its change from the stream", async () => {
		const opened = featureFlagsOpen({ env, steps });
		try {
			await opened.featureFlags.ready;
			const get = () =>
				featureFlagsForActor({
					actor,
					featureFlags: opened.featureFlags,
				}).get("exampleFlag");
			expect(await get()).toBe(true);
			await flagSet({ enabled: false });
			// The next evaluation reads the pushed state, not a poll: the client has no timer.
			await expect.poll(get).toBe(false);
		} finally {
			await opened.steps.resources[0]?.close();
		}
	});
});

const appCreate = () => {
	const { proxy } = featureFlagsOpenSettingsGet({ env });
	const app = httpRouterCreate();
	app.onError(httpErrorHandle);
	app.use("*", async (c, next) => {
		c.set("actor", actor);
		await next();
	});
	if (proxy) app.route(proxy.path, featureFlagsProxyRoutesCreate(proxy));
	return app;
};

describe("the same-origin route against Flipt", () => {
	it("reads the snapshot with the browser's token, and Flipt refuses it without", async () => {
		const app = appCreate();
		const snapshot =
			"/client/v2/environments/default/namespaces/default/snapshot";
		const res = await app.request(`/flags${snapshot}`);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			flags: expect.arrayContaining([
				expect.objectContaining({ key: flagKey }),
			]),
		});
		expect((await fetch(`${url}${snapshot}`)).status).toBe(401);
		// The browser client's own first request, with its environment header.
		const first = await app.request(
			"/flags/internal/v1/evaluation/snapshot/namespace/default",
			{ headers: { "x-flipt-environment": "default" } },
		);
		expect(first.status).toBe(200);
	});

	it("passes Flipt's event stream through, and ends it when the browser leaves", async () => {
		const controller = new AbortController();
		const res = await appCreate().request(
			"/flags/client/v2/environments/default/namespaces/default/stream",
			{ headers: { accept: "text/event-stream" }, signal: controller.signal },
		);
		try {
			expect(res.headers.get("content-type")).toContain("text/event-stream");
			const first = await res.body?.getReader().read();
			expect(new TextDecoder().decode(first?.value)).toContain("data:");
		} finally {
			controller.abort();
		}
	});
});

describe("deploy/flipt/default.yml", () => {
	it("leaves off the release check, which holds Flipt's startup on GitHub with no timeout", () => {
		const config = readFileSync(
			new URL("../deploy/flipt/default.yml", import.meta.url),
			"utf8",
		);
		expect(config).toMatch(/^meta:\n {2}check_for_updates: false$/m);
	});
});
