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
			open: open ?? (async () => client as NonNullable<typeof client>),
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
			// boundary: the vendor cases are the wrong keys on purpose
			featureFlagsBrowserFliptCreate({ ...base, ...options } as never),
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
