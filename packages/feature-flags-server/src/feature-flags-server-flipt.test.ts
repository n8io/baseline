import { featureFlagsServerCreate } from "@n8io/baseline-feature-flags/adapter";
import {
	featureFlagsServerContractRun,
	featureFlagsTestDefs,
	featureFlagsTestKinds,
} from "@n8io/baseline-feature-flags/test-contracts";
import { describe, expect, it } from "vitest";
import { featureFlagsServerFliptCreate } from "./feature-flags-server-flipt.ts";
import { featureFlagsServerFliptEvaluationReport } from "./feature-flags-server-flipt-evaluation-report.ts";
import { featureFlagsServerFliptSourceCreate } from "./feature-flags-server-flipt-source.ts";
import { featureFlagsServerTestFliptCreate } from "./feature-flags-server-test-flipt.ts";

const sourceOf = (
	client: ReturnType<typeof featureFlagsServerTestFliptCreate>,
	options: { entityKind?: string; readyTimeoutMs?: number } = {},
) =>
	featureFlagsServerFliptSourceCreate({
		entityKind: options.entityKind ?? "actor",
		open: async () => client,
		readyTimeoutMs: options.readyTimeoutMs ?? 2000,
		retryMs: 1,
	});

const flagsOf = (source: ReturnType<typeof sourceOf>) =>
	featureFlagsServerCreate({
		flags: featureFlagsTestDefs,
		kinds: featureFlagsTestKinds,
		onEvaluation: featureFlagsServerFliptEvaluationReport,
		source,
	});

featureFlagsServerContractRun({
	create: ({ onFallback, values }) =>
		featureFlagsServerCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			onFallback,
			source: sourceOf(featureFlagsServerTestFliptCreate({ values })),
		}),
	name: "Flipt",
});

const actor = { actor: { id: "a1" } } as const;

describe("featureFlagsServerFliptCreate options", () => {
	const base = { flags: featureFlagsTestDefs, url: "http://flipt:8080" };

	it.each([
		["url", { url: " " }],
		["clientToken", { clientToken: "" }],
		["readyTimeoutMs", { readyTimeoutMs: 0 }],
		["retryMs", { retryMs: 1.5 }],
		["vendor.url", { vendor: { url: "http://other" } }],
		[
			"vendor.authentication",
			{ vendor: { authentication: { clientToken: "x" } } },
		],
		["vendor.updateInterval", { vendor: { updateInterval: 5 } }],
	])("throws a TypeError naming %s", (name, options) => {
		expect(() =>
			featureFlagsServerFliptCreate({ ...base, ...options }),
		).toThrow(new RegExp(`featureFlagsServerFliptCreate: .*${name}`));
	});
});

describe("featureFlagsServerFlipt source", () => {
	it("evaluates for the actor's id, with every kind flattened to <kind>.<attribute>", async () => {
		const client = featureFlagsServerTestFliptCreate({
			values: { "item-limit": 3 },
		});
		const featureFlags = flagsOf(sourceOf(client));
		await featureFlags.ready;
		await featureFlags
			.context({
				actor: { attributes: { admin: true, plan: "pro" }, id: "a1" },
				customer: { attributes: { seats: 4 }, id: "c1" },
			})
			.get("itemLimit");
		expect(client.requests).toEqual([
			{
				context: {
					"actor.admin": "true",
					"actor.id": "a1",
					"actor.plan": "pro",
					"customer.id": "c1",
					"customer.seats": "4",
				},
				entityId: "a1",
				flagKey: "item-limit",
			},
		]);
	});

	it("takes the entity id from entityKind, and is anonymous without that kind", async () => {
		const client = featureFlagsServerTestFliptCreate({
			values: { "item-limit": 3 },
		});
		const featureFlags = flagsOf(sourceOf(client, { entityKind: "customer" }));
		await featureFlags.ready;
		await featureFlags
			.context({ actor: { id: "a1" }, customer: { id: "c1" } })
			.get("itemLimit");
		await featureFlags.context(actor).get("itemLimit");
		expect(client.requests.map(({ entityId }) => entityId)).toEqual([
			"c1",
			"anonymous",
		]);
	});

	it("reads a number from a numeric key or the attachment's value, and an object from the attachment", async () => {
		const featureFlags = flagsOf(
			sourceOf(
				featureFlagsServerTestFliptCreate({
					flags: {
						"item-limit": {
							defaultVariant: "v",
							type: "variant",
							variants: { v: { value: 7 } },
						},
					},
					values: { theme: { mode: "dark" } },
				}),
			),
		);
		await featureFlags.ready;
		const handle = featureFlags.context(actor);
		expect(await handle.get("itemLimit")).toBe(7);
		expect(await handle.get("theme")).toEqual({ mode: "dark" });
		const keyed = flagsOf(
			sourceOf(
				featureFlagsServerTestFliptCreate({ values: { "item-limit": 4 } }),
			),
		);
		await keyed.ready;
		expect(await keyed.context(actor).get("itemLimit")).toBe(4);
	});

	it("reads a flag's default variant, and a disabled flag's, as Flipt answers", async () => {
		const featureFlags = flagsOf(
			sourceOf(
				featureFlagsServerTestFliptCreate({
					flags: {
						"item-limit": {
							defaultVariant: "25",
							enabled: false,
							type: "variant",
							variants: { "25": undefined },
						},
					},
				}),
			),
		);
		await featureFlags.ready;
		expect(await featureFlags.context(actor).get("itemLimit")).toBe(25);
	});

	it("reads a variant flag with no variant to give as the declared value, not as a failure", async () => {
		const fallbacks: unknown[] = [];
		const featureFlags = featureFlagsServerCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			onFallback: (fallback) => fallbacks.push(fallback),
			source: sourceOf(
				featureFlagsServerTestFliptCreate({
					flags: {
						"item-limit": {
							enabled: false,
							type: "variant",
							variants: { "25": undefined },
						},
					},
				}),
			),
		});
		await featureFlags.ready;
		expect(await featureFlags.context(actor).get("itemLimit")).toBe(10);
		expect(fallbacks).toEqual([]);
	});

	it("falls back, and logs wrongType, for an attachment that is not the declared type", async () => {
		const fallbacks: unknown[] = [];
		const featureFlags = featureFlagsServerCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			onFallback: (fallback) => fallbacks.push(fallback),
			source: sourceOf(
				featureFlagsServerTestFliptCreate({
					values: { "item-limit": { not: "a number" }, theme: [1] },
				}),
			),
		});
		await featureFlags.ready;
		const handle = featureFlags.context(actor);
		expect(await handle.get("itemLimit")).toBe(10);
		expect(await handle.get("theme")).toEqual({ mode: "light" });
		expect(fallbacks).toEqual([
			{ flag: "itemLimit", key: "item-limit", reason: "wrongType" },
			{ flag: "theme", key: "theme", reason: "wrongType" },
		]);
	});

	it("reports ready failed when Flipt is down, then connects on a retry", async () => {
		const client = featureFlagsServerTestFliptCreate({
			values: { "item-limit": 3 },
		});
		let tries = 0;
		const featureFlags = featureFlagsServerCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			source: featureFlagsServerFliptSourceCreate({
				entityKind: "actor",
				open: async () => {
					tries += 1;
					if (tries < 3) {
						throw new Error("connect ECONNREFUSED");
					}
					return client;
				},
				readyTimeoutMs: 2000,
				retryMs: 1,
			}),
		});
		expect(await featureFlags.ready).toBe("failed");
		expect(await featureFlags.context(actor).get("itemLimit")).toBe(10);
		await expect
			.poll(() => featureFlags.context(actor).get("itemLimit"))
			.toBe(3);
		await featureFlags.close();
		expect(client.closes()).toBe(1);
	});

	it("settles ready as timeout when Flipt does not answer in time, and closes a late client", async () => {
		const client = featureFlagsServerTestFliptCreate({ values: {} });
		const release: { resolve: () => void } = { resolve: () => undefined };
		const featureFlags = featureFlagsServerCreate({
			flags: featureFlagsTestDefs,
			kinds: featureFlagsTestKinds,
			source: featureFlagsServerFliptSourceCreate({
				entityKind: "actor",
				open: () =>
					new Promise((resolve) => {
						release.resolve = () => resolve(client);
					}),
				readyTimeoutMs: 1,
				retryMs: 1,
			}),
		});
		expect(await featureFlags.ready).toBe("timeout");
		await featureFlags.close();
		release.resolve();
		await expect.poll(() => client.closes()).toBe(1);
	});
});

describe("featureFlagsServerFlipt source before and after the client", () => {
	const never = (): Promise<never> => new Promise(() => undefined);
	const read = {
		context: actor,
		fallback: 10,
		key: "item-limit",
	};

	it("fails a read as vendorError until the client is open", async () => {
		const source = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: never,
			readyTimeoutMs: 1,
			retryMs: 1,
		});
		expect(await source.read(read)).toEqual({
			found: false,
			reason: "vendorError",
		});
		await source.close();
	});

	it("closes before the client opened without throwing, and closes the client once it does", async () => {
		const client = featureFlagsServerTestFliptCreate({ values: {} });
		const source = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: async () => client,
			readyTimeoutMs: 2000,
			retryMs: 1,
		});
		await source.ready;
		await source.close();
		expect(client.closes()).toBe(1);
		expect(await source.read(read)).toEqual({
			found: false,
			reason: "vendorError",
		});
		const unopened = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: never,
			readyTimeoutMs: 1,
			retryMs: 1,
		});
		await expect(unopened.close()).resolves.toBeUndefined();
	});

	it("opens the client once when the first try connects", async () => {
		let opens = 0;
		const source = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: async () => {
				opens += 1;
				return featureFlagsServerTestFliptCreate({ values: {} });
			},
			readyTimeoutMs: 2000,
			retryMs: 5,
		});
		expect(await source.ready).toBe("connected");
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(opens).toBe(1);
		await source.close();
	});

	it("stops retrying once a retry connects", async () => {
		let opens = 0;
		const source = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: async () => {
				opens += 1;
				if (opens < 3) {
					throw new Error("ECONNREFUSED");
				}
				return featureFlagsServerTestFliptCreate({ values: {} });
			},
			readyTimeoutMs: 2000,
			retryMs: 5,
		});
		await expect.poll(() => opens, { timeout: 2000 }).toBe(3);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(opens).toBe(3);
		await source.close();
	});

	it("waits retryMs between tries, and stops when closed", async () => {
		let opens = 0;
		const source = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: async () => {
				opens += 1;
				throw new Error("ECONNREFUSED");
			},
			readyTimeoutMs: 2000,
			retryMs: 40,
		});
		expect(await source.ready).toBe("failed");
		await new Promise((resolve) => setTimeout(resolve, 110));
		await source.close();
		const atClose = opens;
		expect(atClose).toBeGreaterThanOrEqual(2);
		expect(atClose).toBeLessThanOrEqual(4);
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(opens).toBeLessThanOrEqual(atClose + 1);
	});

	it("reports failed, not connected, when closed while the client was still opening", async () => {
		const client = featureFlagsServerTestFliptCreate({ values: {} });
		const release: { resolve: () => void } = { resolve: () => undefined };
		const source = featureFlagsServerFliptSourceCreate({
			entityKind: "actor",
			open: () =>
				new Promise((resolve) => {
					release.resolve = () => resolve(client);
				}),
			readyTimeoutMs: 2000,
			retryMs: 1,
		});
		await source.close();
		release.resolve();
		expect(await source.ready).toBe("failed");
		expect(client.closes()).toBe(1);
	});
});

describe("featureFlagsServerFliptCreate against no Flipt", () => {
	it("reports ready failed, and reads the fallbacks, when Flipt does not answer", async () => {
		const fallbacks: unknown[] = [];
		const featureFlags = featureFlagsServerFliptCreate({
			flags: featureFlagsTestDefs,
			onFallback: (fallback) => fallbacks.push(fallback),
			retryMs: 60_000,
			url: "http://127.0.0.1:1",
		});
		expect(await featureFlags.ready).toBe("failed");
		expect(await featureFlags.context(actor).get("itemLimit")).toBe(10);
		expect(fallbacks).toEqual([
			{ flag: "itemLimit", key: "item-limit", reason: "vendorError" },
		]);
		await featureFlags.close();
	});
});
