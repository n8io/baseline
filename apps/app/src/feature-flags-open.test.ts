import { describe, expect, it } from "vitest";
import { featureFlagsForActor } from "./feature-flags-for-actor.ts";
import {
	featureFlagsOpen,
	featureFlagsOpenSettingsGet,
} from "./feature-flags-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

const steps: ShutdownSteps = { intakes: [], resources: [] };
const actor = { id: "a1", kind: "user", scopes: [] } as const;

describe("featureFlagsOpen", () => {
	it("answers every flag with its fallback, with nothing to close, when no service is chosen", async () => {
		const opened = featureFlagsOpen({ env: {}, steps });
		expect(opened.steps).toEqual(steps);
		expect(
			await featureFlagsForActor({
				actor,
				featureFlags: opened.featureFlags,
			}).get("exampleFlag"),
		).toBe(false);
	});

	it("opens LaunchDarkly with an SDK key, answers its fallbacks while offline, and closes at shutdown", async () => {
		// Offline, so nothing leaves the process.
		const opened = featureFlagsOpen({
			env: { LAUNCHDARKLY_SDK_KEY: "sdk-test" },
			steps,
			vendor: { launchDarkly: { offline: true, sendEvents: false } },
		});
		expect(opened.steps.resources.map((s) => s.name)).toEqual([
			"feature flags",
		]);
		await opened.featureFlags.ready;
		expect(
			await featureFlagsForActor({
				actor,
				featureFlags: opened.featureFlags,
			}).get("exampleFlag"),
		).toBe(false);
		await opened.steps.resources[0]?.close();
	});

	it("opens Flipt with FLIPT_URL, ahead of a LaunchDarkly key, and closes at shutdown", async () => {
		// Nothing listens there: the first read waits for `ready`, then answers its fallback.
		const opened = featureFlagsOpen({
			env: {
				FLIPT_TOKEN: "t",
				FLIPT_URL: "http://127.0.0.1:1",
				LAUNCHDARKLY_SDK_KEY: "sdk-test",
			},
			steps,
		});
		expect(opened.steps.resources.map((s) => s.name)).toEqual([
			"feature flags",
		]);
		await opened.steps.resources[0]?.close();
	});
});

describe("the browser's side of the choice", () => {
	const flipt = {
		FLIPT_BROWSER_TOKEN: "b",
		FLIPT_ENVIRONMENT: "prod",
		FLIPT_NAMESPACE: "web",
		FLIPT_URL: "http://flipt:8080",
		LAUNCHDARKLY_CLIENT_SIDE_ID: "csid",
	};

	it("sends Flipt's same-origin route, never its address or a token", () => {
		const settings = featureFlagsOpenSettingsGet({ env: flipt }).client;
		expect(settings).toEqual({
			environment: "prod",
			namespace: "web",
			url: "/flags",
		});
		expect(JSON.stringify(settings)).not.toContain("flipt:8080");
		expect(JSON.stringify(settings)).not.toContain('"b"');
	});

	it("defaults Flipt's environment and namespace", () => {
		expect(
			featureFlagsOpenSettingsGet({
				env: { FLIPT_URL: "http://flipt:8080" },
			}).client,
		).toEqual({ environment: "default", namespace: "default", url: "/flags" });
	});

	it("sends LaunchDarkly's client-side ID without Flipt", () => {
		expect(
			featureFlagsOpenSettingsGet({
				env: { LAUNCHDARKLY_CLIENT_SIDE_ID: "csid" },
			}).client,
		).toEqual({ clientSideId: "csid" });
		expect(featureFlagsOpenSettingsGet({ env: {} }).client).toBeNull();
	});

	it("needs no CSP origin for Flipt, and LaunchDarkly's with a client-side ID", () => {
		expect(featureFlagsOpenSettingsGet({ env: flipt }).origins).toEqual([]);
		expect(featureFlagsOpenSettingsGet({ env: {} }).origins).toEqual([]);
		expect(
			featureFlagsOpenSettingsGet({
				env: { LAUNCHDARKLY_CLIENT_SIDE_ID: "csid" },
			}).origins.length,
		).toBeGreaterThan(0);
	});

	it("proxies only for Flipt, with the browser's token", () => {
		expect(featureFlagsOpenSettingsGet({ env: flipt }).proxy).toEqual({
			allowed: [
				"/client/v2/environments/prod/namespaces/web",
				"/internal/v1/evaluation/snapshot/namespace/web",
			],
			headers: { "x-flipt-environment": "prod" },
			path: "/flags",
			token: "b",
			upstream: "http://flipt:8080",
		});
		expect(
			featureFlagsOpenSettingsGet({ env: { FLIPT_URL: "http://flipt:8080" } })
				.proxy?.token,
		).toBeNull();
		expect(featureFlagsOpenSettingsGet({ env: {} }).proxy).toBeNull();
	});
});

describe("the CSP's script sources", () => {
	it("allows WebAssembly for Flipt's browser client only", () => {
		expect(
			featureFlagsOpenSettingsGet({ env: { FLIPT_URL: "http://flipt:8080" } })
				.scriptSrc,
		).toEqual(["'wasm-unsafe-eval'"]);
		expect(
			featureFlagsOpenSettingsGet({
				env: { LAUNCHDARKLY_CLIENT_SIDE_ID: "csid" },
			}).scriptSrc,
		).toEqual([]);
	});
});
