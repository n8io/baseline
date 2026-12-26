import type { Actor } from "@n8io/baseline-authn";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { FooNotFoundError } from "../domain/errors.ts";
import { FooListInput, fooScopes } from "../domain/foo.ts";
import { fooInput, fooInputOther } from "../testing/foo-input.ts";

const actor: Actor = { id: "u1", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

// Who may read a foo: fooReadOwner, through the Use cases. model-create --shared leaves this file out.
describe("reads by owner", () => {
	it("answers another person as if the foo did not exist, also from the cache", async () => {
		const { useCases } = contextsCreate(connections).fooContext;
		const created = await useCases.fooCreate(actor, fooInput);
		if (!created.ok) throw created.error;
		const fooId = created.value.id;
		const stranger: Actor = { id: "u2", kind: "user", scopes: [] };

		const before = await useCases.fooGet(stranger, { fooId });
		await useCases.fooGet(actor, { fooId });
		const after = await useCases.fooGet(stranger, { fooId });

		expect(before).toEqual(err(expect.any(FooNotFoundError)));
		expect(after).toEqual(err(expect.any(FooNotFoundError)));
	});

	it.each(fooScopes)("lets a holder of %s read any foo", async (scope) => {
		const { useCases } = contextsCreate(connections).fooContext;
		const created = await useCases.fooCreate(actor, fooInput);
		if (!created.ok) throw created.error;

		expect(
			await useCases.fooGet(
				{ id: "u2", kind: "user", scopes: [scope] },
				{ fooId: created.value.id },
			),
		).toEqual(ok(created.value));
	});

	it("lists and counts only the Actor's own foos, and everyone's for a holder of foo:read", async () => {
		const { useCases } = contextsCreate(connections).fooContext;
		const other: Actor = { id: "u2", kind: "user", scopes: [] };
		const mine = await useCases.fooCreate(actor, fooInput);
		const theirs = await useCases.fooCreate(other, fooInputOther);
		if (!mine.ok || !theirs.ok) throw new Error("setup failed");
		const listed = async (as: Actor) => {
			const result = await useCases.fooList(
				as,
				FooListInput.parse({ count: true }),
			);
			if (!result.ok) throw result.error;
			const { items, total } = result.value;
			return { ids: items.map((foo) => foo.id).toSorted(), total };
		};

		expect(await listed(actor)).toEqual({
			ids: [mine.value.id],
			total: 1,
		});
		expect(await listed({ ...other, scopes: ["foo:read"] })).toEqual({
			ids: [mine.value.id, theirs.value.id].toSorted(),
			total: 2,
		});
	});
});
