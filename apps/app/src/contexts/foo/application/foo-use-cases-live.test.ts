import type { Actor } from "@n8io/baseline-authn";
import type { LiveHub } from "@n8io/baseline-live";
import { queueTestConsumerRun } from "@n8io/baseline-queue/testing";
import type { RedisClient } from "@n8io/baseline-redis";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { liveHubOpen } from "../../../live-hub-open.ts";
import { fooInput, fooInputOther } from "../testing/foo-input.ts";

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
	it("sends nothing until the Event is handled, then foo.updated for a rename and foo.deleted for a delete", async () => {
		const { deliver, sent, useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const fooId = created.value.id;

		await useCases.fooUpdate(owner, { fooId, ...fooInputOther });
		await useCases.fooDelete(owner, { fooId });
		expect(sent).toEqual([]);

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
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const fooId = created.value.id;

		expect(
			await useCases.fooUpdate(owner, { fooId, ...fooInputOther }),
		).toMatchObject({ ok: true, value: fooInputOther });
		for (const consumer of handlers.filter((c) =>
			["foo.foo-updated-live", "foo.foo-deleted-live"].includes(c.queueName),
		)) {
			expect(await queueTestConsumerRun({ consumer, data: { fooId } })).toEqual(
				{ ok: true, value: undefined },
			);
		}
	});
});
