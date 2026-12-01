import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import type { LiveHub } from "@n8io/baseline-live";
import { queueTestConsumerRun } from "@n8io/baseline-queue/testing";
import type { RedisClient } from "@n8io/baseline-redis";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { liveHubOpen } from "../../../live-hub-open.ts";

// The live updates the live Event handlers send for each change; the live piece owns this file.
const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

// The context on a live hub that keeps what it was given to send.
const setup = () => {
	const sent: { channel: string; update: Parameters<LiveHub["send"]>[1] }[] =
		[];
	const { handlers, useCases } = contextsCreate({
		...connections,
		liveHub: {
			...connections.liveHub,
			send: async (channel, update) => {
				sent.push({ channel, update });
			},
		},
	}).fooContext;
	// Runs one Event through the live handlers, as the Worker does.
	const deliver = async (name: string, data: { fooId: string }) => {
		for (const consumer of handlers.filter(
			(c) =>
				c.eventName === name &&
				["foo.foo-updated-live", "foo.foo-deleted-live"].includes(c.queueName),
		)) {
			expect(await queueTestConsumerRun({ consumer, data })).toEqual({
				ok: true,
				value: undefined,
			});
		}
	};
	return { deliver, sent, useCases };
};

describe("foo live updates", () => {
	it("sends foo.updated for a rename and foo.deleted for a delete (on memory:// in process)", async () => {
		const { sent, useCases } = setup();
		const created = await useCases.fooCreate(owner, { name: "alpha" });
		if (!created.ok) throw created.error;
		const fooId = created.value.id;

		await useCases.fooUpdate(owner, { fooId, name: "gamma" });
		await useCases.fooDelete(owner, { fooId });

		expect(sent).toEqual([
			{ channel: "foo", update: { id: fooId, type: "foo.updated" } },
			{ channel: "foo", update: { id: fooId, type: "foo.deleted" } },
		]);
	});

	it("sends the update when the Worker's live handler runs the Event", async () => {
		const { deliver, sent } = setup();
		const fooId = idCreate("foo");

		await deliver("foo.updated", { fooId });
		await deliver("foo.deleted", { fooId });

		expect(sent).toEqual([
			{ channel: "foo", update: { id: fooId, type: "foo.updated" } },
			{ channel: "foo", update: { id: fooId, type: "foo.deleted" } },
		]);
	});

	it("still finishes when the hub cannot send", async () => {
		const publish = async (): Promise<never> => {
			throw new Error("Redis is down");
		};
		const { handlers, useCases } = contextsCreate({
			...connections,
			liveHub: liveHubOpen({
				redis: { publish } as unknown as RedisClient,
				role: "publisher",
				steps: { intakes: [], resources: [] },
			}).liveHub,
		}).fooContext;
		const created = await useCases.fooCreate(owner, { name: "alpha" });
		if (!created.ok) throw created.error;
		const fooId = created.value.id;

		expect(
			await useCases.fooUpdate(owner, { fooId, name: "gamma" }),
		).toMatchObject({ ok: true, value: { name: "gamma" } });
		for (const consumer of handlers.filter((c) =>
			["foo.foo-updated-live", "foo.foo-deleted-live"].includes(c.queueName),
		)) {
			expect(await queueTestConsumerRun({ consumer, data: { fooId } })).toEqual(
				{ ok: true, value: undefined },
			);
		}
	});
});
