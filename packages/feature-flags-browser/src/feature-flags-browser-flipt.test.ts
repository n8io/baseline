import type { FeatureFlagFallback } from "@n8io/baseline-feature-flags";
import {
	featureFlagsClientCreate,
	featureFlagsContextFreeze,
} from "@n8io/baseline-feature-flags/adapter";
import {
	featureFlagsClientContractRun,
	featureFlagsTestDefs,
	featureFlagsTestKinds,
} from "@n8io/baseline-feature-flags/test-contracts";
import { describe, expect, it } from "vitest";
import { featureFlagsBrowserFliptCreate } from "./feature-flags-browser-flipt.ts";
import { featureFlagsBrowserFliptSourceCreate } from "./feature-flags-browser-flipt-source.ts";
import { featureFlagsBrowserTestFliptCreate } from "./feature-flags-browser-test-flipt.ts";
import { featureFlagsBrowserTestUnavailableExpect } from "./feature-flags-browser-test-unavailable.ts";

const actorA = featureFlagsContextFreeze({ actor: { id: "a1" } });

const clientOf = ({
	client,
	context = actorA,
	onFallback = () => undefined,
	open,
	readyTimeoutMs = 2000,
}: {
	client?: ReturnType<typeof featureFlagsBrowserTestFliptCreate>;
	context?: typeof actorA;
	onFallback?: (fallback: FeatureFlagFallback) => void;
	open?: () => Promise<ReturnType<typeof featureFlagsBrowserTestFliptCreate>>;
	readyTimeoutMs?: number;
}) =>
	featureFlagsClientCreate({
		flags: featureFlagsTestDefs,
		kinds: featureFlagsTestKinds,
		onFallback,
		source: featureFlagsBrowserFliptSourceCreate({
			context,
			entityKind: "actor",
			open:
				open ??
				(async () =>
					client ?? featureFlagsBrowserTestFliptCreate({ values: () => ({}) })),
			readyTimeoutMs,
			retryMs: 1,
		}),
	});

featureFlagsClientContractRun({
	create: ({ onFallback, values }) => {
		const flipt = featureFlagsBrowserTestFliptCreate({ values });
		return {
			client: clientOf({ client: flipt, onFallback }),
			valuesSet: (next) => flipt.valuesSet(next),
		};
	},
	name: "Flipt",
});

describe("featureFlagsBrowserFliptCreate options", () => {
	const base = {
		context: { actor: { id: "a1" } },
		flags: featureFlagsTestDefs,
		url: "/flags",
	};

	it.each([
		["url", { url: "" }],
		["readyTimeoutMs", { readyTimeoutMs: 0 }],
		["retryMs", { retryMs: -1 }],
		["vendor.url", { vendor: { url: "http://other" } }],
		[
			"vendor.authentication",
			{ vendor: { authentication: { clientToken: "x" } } },
		],
		["vendor.fetchMode", { vendor: { fetchMode: "polling" } }],
	])("throws a TypeError naming %s", (name, options) => {
		expect(() =>
			// the vendor cases are the wrong keys on purpose, so the call is not typed
			Reflect.apply(featureFlagsBrowserFliptCreate, undefined, [
				{ ...base, ...options },
			]),
		).toThrow(new RegExp(`featureFlagsBrowserFliptCreate: .*${name}`));
	});
});

describe("featureFlagsBrowserFlipt source", () => {
	it("evaluates for the actor's id with every kind flattened, and follows a context change", async () => {
		const flipt = featureFlagsBrowserTestFliptCreate({
			values: () => ({ "item-limit": 3 }),
		});
		const client = clientOf({ client: flipt });
		await client.ready;
		client.flags.get("itemLimit");
		await client.contextSet({
			actor: { attributes: { plan: "pro" }, id: "b2" },
			customer: { id: "c1" },
		});
		client.flags.get("itemLimit");
		expect(flipt.requests[0]).toEqual({
			context: { "actor.id": "a1" },
			entityId: "a1",
			flagKey: "item-limit",
		});
		expect(flipt.requests.at(-1)).toEqual({
			context: {
				"actor.id": "b2",
				"actor.plan": "pro",
				"customer.id": "c1",
			},
			entityId: "b2",
			flagKey: "item-limit",
		});
	});

	it("reads a number from a numeric key and an object from the variant attachment", async () => {
		const client = clientOf({
			client: featureFlagsBrowserTestFliptCreate({
				values: () => ({ "item-limit": 7, theme: { mode: "dark" } }),
			}),
		});
		await client.ready;
		expect(client.flags.get("itemLimit")).toBe(7);
		expect(client.flags.get("theme")).toEqual({ mode: "dark" });
	});

	it("uses the anonymous entity id for a context without the entity kind", async () => {
		const flipt = featureFlagsBrowserTestFliptCreate({
			values: () => ({ "item-limit": 3 }),
		});
		const client = clientOf({
			client: flipt,
			context: featureFlagsContextFreeze({}),
		});
		await client.ready;
		client.flags.get("itemLimit");
		expect(flipt.requests[0]?.entityId).toBe("anonymous");
	});

	it("reports ready failed when Flipt is down, then connects on a retry and tells subscribers", async () => {
		const flipt = featureFlagsBrowserTestFliptCreate({
			values: () => ({ "item-limit": 3 }),
		});
		let tries = 0;
		const client = clientOf({
			open: async () => {
				tries += 1;
				if (tries < 3) {
					throw new Error("Failed to fetch");
				}
				return flipt;
			},
		});
		const changes: string[] = [];
		client.flags.subscribe("itemLimit", () => {
			changes.push("changed");
		});
		expect(await client.ready).toBe("failed");
		expect(client.flags.get("itemLimit")).toBe(10);
		await expect.poll(() => client.flags.get("itemLimit")).toBe(3);
		expect(changes).toEqual(["changed"]);
		await client.close();
		expect(flipt.closes()).toBe(1);
	});

	it("settles ready as timeout, and closes a client that connects after close", async () => {
		const flipt = featureFlagsBrowserTestFliptCreate({ values: () => ({}) });
		const release: { resolve: () => void } = { resolve: () => undefined };
		const client = clientOf({
			open: () =>
				new Promise((resolve) => {
					release.resolve = () => resolve(flipt);
				}),
			readyTimeoutMs: 1,
		});
		expect(await client.ready).toBe("timeout");
		await client.close();
		release.resolve();
		await expect.poll(() => flipt.closes()).toBe(1);
	});
});

describe("featureFlagsBrowserFlipt source before and after the client", () => {
	const never = (): Promise<never> => new Promise(() => undefined);
	const read = { fallback: 10, key: "item-limit" };
	const sourceOf = (
		open: () => Promise<ReturnType<typeof featureFlagsBrowserTestFliptCreate>>,
		retryMs = 1,
	) =>
		featureFlagsBrowserFliptSourceCreate({
			context: actorA,
			entityKind: "actor",
			open,
			readyTimeoutMs: 2000,
			retryMs,
		});
	const fliptOf = () =>
		featureFlagsBrowserTestFliptCreate({ values: () => ({}) });
	const wait = (ms: number) =>
		new Promise((resolve) => setTimeout(resolve, ms));

	it("fails a read as vendorError until the client is open, and again after close", async () => {
		const unopened = sourceOf(never);
		expect(unopened.read(read)).toEqual({
			found: false,
			reason: "vendorError",
		});
		await expect(unopened.close()).resolves.toBeUndefined();
		const flipt = fliptOf();
		const opened = sourceOf(async () => flipt);
		expect(await opened.ready).toBe("connected");
		await opened.close();
		expect(flipt.closes()).toBe(1);
		expect(opened.read(read)).toEqual({ found: false, reason: "vendorError" });
	});

	it("tells subscribers of a context change and of a connect, until they unsubscribe or it closes", async () => {
		const source = sourceOf(async () => fliptOf());
		const kept: string[] = [];
		const dropped: string[] = [];
		const afterClose: string[] = [];
		source.subscribe(() => kept.push("kept"));
		source.subscribe(() => dropped.push("dropped"))();
		await source.ready;
		expect(kept).toEqual(["kept"]);
		await source.contextSet(actorA);
		expect(kept).toEqual(["kept", "kept"]);
		expect(dropped).toEqual([]);
		source.subscribe(() => afterClose.push("late"));
		await source.close();
		await source.contextSet(actorA);
		expect(kept).toHaveLength(2);
		expect(afterClose).toEqual([]);
	});

	it("opens the client once when the first try connects", async () => {
		let opens = 0;
		const source = sourceOf(async () => {
			opens += 1;
			return fliptOf();
		}, 5);
		expect(await source.ready).toBe("connected");
		await wait(50);
		expect(opens).toBe(1);
		await source.close();
	});

	it("stops retrying once a retry connects", async () => {
		let opens = 0;
		const source = sourceOf(async () => {
			opens += 1;
			if (opens < 3) {
				throw new Error("Failed to fetch");
			}
			return fliptOf();
		}, 5);
		await expect.poll(() => opens, { timeout: 2000 }).toBe(3);
		await wait(50);
		expect(opens).toBe(3);
		await source.close();
	});

	it("waits retryMs between tries, and stops when closed", async () => {
		let opens = 0;
		const source = sourceOf(async () => {
			opens += 1;
			throw new Error("Failed to fetch");
		}, 40);
		expect(await source.ready).toBe("failed");
		await wait(110);
		await source.close();
		const atClose = opens;
		expect(atClose).toBeGreaterThanOrEqual(2);
		expect(atClose).toBeLessThanOrEqual(4);
		await wait(100);
		expect(opens).toBeLessThanOrEqual(atClose + 1);
	});

	it("reports failed, not connected, when closed while the client was still opening", async () => {
		const flipt = fliptOf();
		const release: { resolve: () => void } = { resolve: () => undefined };
		const source = sourceOf(
			() =>
				new Promise((resolve) => {
					release.resolve = () => resolve(flipt);
				}),
		);
		await source.close();
		release.resolve();
		expect(await source.ready).toBe("failed");
		expect(flipt.closes()).toBe(1);
	});
});

describe("featureFlagsBrowserFliptCreate against no Flipt", () => {
	it("reports ready failed, and reads the fallbacks, when Flipt does not answer", async () => {
		const fallbacks: FeatureFlagFallback[] = [];
		const client = featureFlagsBrowserFliptCreate({
			context: { actor: { id: "a1" } },
			flags: featureFlagsTestDefs,
			onFallback: (fallback) => fallbacks.push(fallback),
			retryMs: 60_000,
			url: "http://127.0.0.1:1",
		});
		await featureFlagsBrowserTestUnavailableExpect({
			client,
			fallbacks,
			ready: ["failed"],
		});
	});
});
