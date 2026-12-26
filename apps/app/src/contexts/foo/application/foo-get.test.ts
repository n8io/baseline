import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { FooNotFoundError } from "../domain/errors.ts";
import { fooScopes } from "../domain/foo.ts";

const actor: Actor = { id: "u1", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

describe("fooGet", () => {
	it("returns the foo", async () => {
		const { useCases } = contextsCreate(connections).fooContext;
		const created = await useCases.fooCreate(actor, { name: "alpha" });
		if (!created.ok) throw created.error;

		const result = await useCases.fooGet(actor, { fooId: created.value.id });

		expect(result).toEqual({ ok: true, value: created.value });
	});

	it("returns FooNotFoundError for an unknown id", async () => {
		const { useCases } = contextsCreate(connections).fooContext;
		const result = await useCases.fooGet(actor, { fooId: idCreate("foo") });

		expect(result).toEqual(err(expect.any(FooNotFoundError)));
	});

	// model-create-start: owner-reads
	it("answers another person as if the foo did not exist, also from the cache", async () => {
		const { useCases } = contextsCreate(connections).fooContext;
		const created = await useCases.fooCreate(actor, { name: "alpha" });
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
		const created = await useCases.fooCreate(actor, { name: "alpha" });
		if (!created.ok) throw created.error;

		expect(
			await useCases.fooGet(
				{ id: "u2", kind: "user", scopes: [scope] },
				{ fooId: created.value.id },
			),
		).toEqual(ok(created.value));
	});
	// model-create-end: owner-reads
});
