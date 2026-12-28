import { TestData } from "@launchdarkly/node-server-sdk/integrations";
import { LaunchDarklyProvider } from "@launchdarkly/openfeature-node-server";
import { featureFlagsDefine } from "@n8io/baseline-feature-flags";
import {
	featureFlagsServerContractRun,
	featureFlagsTestDefs,
	featureFlagsTestKinds,
} from "@n8io/baseline-feature-flags/test-contracts";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { OpenFeature } from "@openfeature/server-sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { featureFlagsServerLaunchDarklyCreate } from "./feature-flags-server-launch-darkly.ts";
import { featureFlagsServerLoggerDefault } from "./feature-flags-server-logger-default.ts";
import { featureFlagsServerTestLogsCapture } from "./feature-flags-server-test-logs.ts";
import { featureFlagsServerTestUnavailableExpect } from "./feature-flags-server-test-unavailable.ts";

// LaunchDarkly's offline test data: the real SDK and provider, with no network.
const testDataCreate = (
	values: Readonly<Record<string, unknown>>,
): TestData => {
	const testData = new TestData();
	for (const [key, value] of Object.entries(values)) {
		void testData.update(testData.flag(key).valueForAll(value));
	}
	return testData;
};

// A LaunchDarkly that cannot start: its update processor reports a connection error.
const vendorFailing: Parameters<
	typeof featureFlagsServerLaunchDarklyCreate
>[0]["vendor"] = {
	sendEvents: false,
	updateProcessor: (_context, _updates, _ok, errorHandler) => ({
		close: () => undefined,
		start: () => errorHandler?.(new Error("no connection")),
	}),
};

const vendorOf = (testData: TestData) =>
	({ sendEvents: false, updateProcessor: testData.getFactory() }) as const;

featureFlagsServerContractRun({
	create: ({ onFallback, values }) =>
		featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			onFallback,
			sdkKey: "sdk-test",
			vendor: vendorOf(testDataCreate(values)),
		}),
	name: "LaunchDarkly",
});

const actor = { actor: { id: "a1" } } as const;

const { clear, records } = featureFlagsServerTestLogsCapture();

describe("featureFlagsServerLaunchDarklyCreate", () => {
	it("targets by kind: each kind's id and attributes reach the rules", async () => {
		const testData = new TestData();
		await testData.update(
			testData
				.flag("item-limit")
				.variations(10, 99)
				.fallthroughVariation(0)
				.variationForContext("actor", "vip", 1)
				.ifMatch("customer", "plan", "pro")
				.thenReturn(1),
		);
		const featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			sdkKey: "sdk-test",
			vendor: vendorOf(testData),
		});
		await featureFlags.ready;
		const free = featureFlags.context({
			actor: { id: "a1" },
			customer: { attributes: { plan: "free" }, id: "c1" },
		});
		const pro = featureFlags.context({
			actor: { id: "a1" },
			customer: { attributes: { plan: "pro" }, id: "c2" },
		});
		expect(await free.get("itemLimit")).toBe(10);
		expect(await pro.get("itemLimit")).toBe(99);
		expect(
			await featureFlags.context({ actor: { id: "vip" } }).get("itemLimit"),
		).toBe(99);
		await featureFlags.close();
	});

	it("serves a flag read with an empty context without falling back", async () => {
		const fallbacks: unknown[] = [];
		const testData = testDataCreate({ "item-limit": 7 });
		await using featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsTestDefs,
			kinds: { actor: "optional", customer: "optional" },
			onFallback: (fallback) => fallbacks.push(fallback),
			sdkKey: "sdk-test",
			vendor: vendorOf(testData),
		});
		await featureFlags.ready;
		expect(await featureFlags.context({}).get("itemLimit")).toBe(7);
		expect(fallbacks).toEqual([]);
	});

	it("settles ready as timeout when LaunchDarkly does not answer, and reads fall back", async () => {
		const fallbacks: unknown[] = [];
		const featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			onFallback: (fallback) => fallbacks.push(fallback),
			readyTimeoutMs: 50,
			sdkKey: "sdk-test",
			vendor: {
				sendEvents: false,
				updateProcessor: () => ({
					close: () => undefined,
					start: () => undefined,
				}),
			},
		});
		await featureFlagsServerTestUnavailableExpect({
			fallbacks,
			featureFlags,
			ready: "timeout",
		});
	});

	it("settles ready as failed when LaunchDarkly cannot start, and reads fall back", async () => {
		const fallbacks: unknown[] = [];
		const featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			onFallback: (fallback) => fallbacks.push(fallback),
			sdkKey: "sdk-test",
			vendor: vendorFailing,
		});
		await featureFlagsServerTestUnavailableExpect({
			fallbacks,
			featureFlags,
			ready: "failed",
		});
	});

	// In this process: loggerTestRecord swaps the Package's default logger's warn, so the fallback
	// is read where it is logged. A child process here only measured Node booting LaunchDarkly,
	// OpenFeature and pino again (0.25 s alone, over 5 s on a busy CI runner).
	it("logs a fallback as a warning by default, with the flag, key and reason", async () => {
		using warn = loggerTestRecord({
			logger: featureFlagsServerLoggerDefault(),
			method: "warn",
		});
		const featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsDefine({
				itemLimit: { key: "item-limit", fallback: 10 },
			}),
			sdkKey: "sdk-test",
			vendor: vendorFailing,
		});
		await featureFlags.ready;
		await featureFlags.context({}).get("itemLimit");
		await featureFlags.close();
		expect(warn.calls).toEqual([
			[
				{ flag: "itemLimit", key: "item-limit", reason: "vendorError" },
				"Feature flag evaluation failed; the flag serves its default",
			],
		]);
	});

	it("reads a flag whose fallback is not a JSON type as the fallback, reporting wrongType", async () => {
		const fallbacks: unknown[] = [];
		const featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsDefine({
				unset: { fallback: undefined, key: "unset", schema: z.undefined() },
			}),
			onFallback: (fallback) => fallbacks.push(fallback),
			sdkKey: "sdk-test",
			vendor: vendorOf(testDataCreate({ unset: "x" })),
		});
		await featureFlags.ready;
		expect(await featureFlags.context({}).get("unset")).toBeUndefined();
		expect(fallbacks).toEqual([
			{ flag: "unset", key: "unset", reason: "wrongType" },
		]);
		await featureFlags.close();
	});

	it("closes only its own instance", async () => {
		const open = () =>
			featureFlagsServerLaunchDarklyCreate({
				flags: featureFlagsTestDefs,
				kinds: featureFlagsTestKinds,
				sdkKey: "sdk-test",
				vendor: vendorOf(testDataCreate({ "item-limit": 3 })),
			});
		const first = open();
		const second = open();
		await Promise.all([first.ready, second.ready]);
		// Counts the provider closes by hand, then puts the real method back.
		const onClose = LaunchDarklyProvider.prototype.onClose;
		let closes = 0;
		LaunchDarklyProvider.prototype.onClose = function (...args) {
			closes += 1;
			return onClose.apply(this, args);
		};
		try {
			await first.close();
			expect(closes).toBeGreaterThan(0);
			expect(await first.context(actor).get("itemLimit")).toBe(10);
			expect(await second.context(actor).get("itemLimit")).toBe(3);
			await second.close();
		} finally {
			LaunchDarklyProvider.prototype.onClose = onClose;
		}
	});

	it("closes through await using, and leaves the default OpenFeature provider alone", async () => {
		const before = OpenFeature.getClient().providerStatus;
		{
			await using featureFlags = featureFlagsServerLaunchDarklyCreate({
				flags: featureFlagsTestDefs,
				kinds: featureFlagsTestKinds,
				sdkKey: "sdk-test",
				vendor: vendorOf(testDataCreate({ "item-limit": 3 })),
			});
			await featureFlags.ready;
			expect(await featureFlags.context(actor).get("itemLimit")).toBe(3);
		}
		expect(OpenFeature.getClient().providerStatus).toBe(before);
	});

	it("records each read as a feature_flag.evaluation event, with no context in it", async () => {
		clear();
		const featureFlags = featureFlagsServerLaunchDarklyCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			sdkKey: "sdk-test",
			vendor: vendorOf(testDataCreate({ "item-limit": 3 })),
		});
		await featureFlags.ready;
		const handle = featureFlags.context({
			actor: { attributes: { email: "jane@example.com" }, id: "user_secret" },
		});
		await handle.get("itemLimit");
		await handle.get("checkoutRedesign");
		await featureFlags.close();
		expect(records.map((record) => record.eventName)).toEqual([
			"feature_flag.evaluation",
			"feature_flag.evaluation",
		]);
		expect(records[0]?.attributes).toMatchObject({
			"feature_flag.key": "item-limit",
			"feature_flag.provider.name": "launchdarkly",
			"feature_flag.result.reason": "default",
		});
		expect(records[0]?.attributes).toHaveProperty(
			"feature_flag.result.variant",
		);
		expect(records[1]?.attributes).toMatchObject({
			"error.type": "flag_not_found",
			"feature_flag.key": "checkout-redesign",
			"feature_flag.result.reason": "error",
		});
		const text = JSON.stringify(records);
		expect(text).not.toContain("jane");
		expect(text).not.toContain("user_secret");
	});
});

describe("featureFlagsServerLaunchDarklyCreate options", () => {
	it("throws a TypeError on an empty sdkKey or a bad readyTimeoutMs", () => {
		expect(() =>
			featureFlagsServerLaunchDarklyCreate({
				flags: featureFlagsTestDefs,
				sdkKey: "",
			}),
		).toThrow(
			new TypeError(
				"featureFlagsServerLaunchDarklyCreate: sdkKey must be a non-empty string",
			),
		);
		expect(() =>
			featureFlagsServerLaunchDarklyCreate({
				flags: featureFlagsTestDefs,
				readyTimeoutMs: Number.NaN,
				sdkKey: "sdk-1",
			}),
		).toThrow(
			"featureFlagsServerLaunchDarklyCreate: readyTimeoutMs must be a whole number from 1 to 2147483647, found NaN",
		);
	});
});
