import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { FooForbiddenError, FooNotFoundError } from "../domain/errors.ts";
import { fooInput, fooInputOther } from "../testing/foo-input.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const stranger: Actor = { id: "other", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

const setup = async () => {
	const { useCases } = contextsCreate(connections).fooContext;
	const created = await useCases.fooCreate(owner, fooInput);
	if (!created.ok) throw created.error;
	return { foo: created.value, useCases };
};

describe("fooDelete", () => {
	it("lets the owner delete, and the next get finds nothing", async () => {
		const { foo, useCases } = await setup();

		const result = await useCases.fooDelete(owner, { fooId: foo.id });

		expect(result).toEqual({ ok: true, value: undefined });
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual(
			err(expect.any(FooNotFoundError)),
		);
	});

	it("answers a stranger FooNotFoundError, and changes nothing", async () => {
		const { foo, useCases } = await setup();

		expect(await useCases.fooDelete(stranger, { fooId: foo.id })).toEqual(
			err(new FooNotFoundError(foo.id)),
		);
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual(ok(foo));
	});

	it("forbids a holder of foo:update, and changes nothing", async () => {
		const { foo, useCases } = await setup();
		const reader = { ...stranger, scopes: ["foo:update"] };

		expect(await useCases.fooDelete(reader, { fooId: foo.id })).toEqual(
			err(expect.any(FooForbiddenError)),
		);
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual(ok(foo));
	});

	it("lets a holder of foo:delete delete", async () => {
		const { foo, useCases } = await setup();
		const result = await useCases.fooDelete(
			{ ...stranger, scopes: ["foo:delete"] },
			{ fooId: foo.id },
		);

		expect(result.ok).toBe(true);
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual(
			err(expect.any(FooNotFoundError)),
		);
	});

	it("deletes once when deleted twice (memory transactions run one at a time)", async () => {
		const { foo, useCases } = await setup();
		const results = await Promise.all([
			useCases.fooDelete(owner, { fooId: foo.id }),
			useCases.fooDelete(owner, { fooId: foo.id }),
		]);

		expect(results).toEqual([
			{ ok: true, value: undefined },
			err(new FooNotFoundError(foo.id)),
		]);
	});

	it("deletes the foo's bars with it and leaves other foos' bars", async () => {
		const { foo, useCases } = await setup();
		const other = await useCases.fooCreate(owner, fooInputOther);
		if (!other.ok) throw other.error;
		await useCases.barCreate(owner, { fooId: foo.id, text: "gone" });
		const kept = await useCases.barCreate(owner, {
			fooId: other.value.id,
			text: "kept",
		});

		await useCases.fooDelete(owner, { fooId: foo.id });

		expect(await useCases.barList(owner, { fooId: foo.id, limit: 50 })).toEqual(
			err(expect.any(FooNotFoundError)),
		);
		expect(
			await useCases.barList(owner, { fooId: other.value.id, limit: 50 }),
		).toEqual(ok({ items: [kept.ok && kept.value], nextCursor: null }));
	});

	it("keeps the bars when the delete is forbidden", async () => {
		const { foo, useCases } = await setup();
		const bar = await useCases.barCreate(owner, {
			fooId: foo.id,
			text: "stays",
		});

		await useCases.fooDelete(
			{ ...stranger, scopes: ["foo:update"] },
			{ fooId: foo.id },
		);

		expect(await useCases.barList(owner, { fooId: foo.id, limit: 50 })).toEqual(
			ok({ items: [bar.ok && bar.value], nextCursor: null }),
		);
	});

	it("returns FooNotFoundError for an unknown id", async () => {
		const { useCases } = await setup();
		const result = await useCases.fooDelete(owner, { fooId: idCreate("foo") });

		expect(result).toEqual(err(expect.any(FooNotFoundError)));
	});

	it("deletes only when the precondition holds, and otherwise keeps the foo", async () => {
		const { foo, useCases } = await setup();

		const refused = await useCases.fooDelete(owner, {
			fooId: foo.id,
			precondition: () => false,
		});
		const kept = await useCases.fooGet(owner, { fooId: foo.id });
		const deleted = await useCases.fooDelete(owner, {
			fooId: foo.id,
			precondition: (locked) => locked.id === foo.id,
		});

		expect(refused).toEqual(
			err(expect.objectContaining({ type: "FooPreconditionFailed" })),
		);
		expect(kept).toEqual({ ok: true, value: foo });
		expect(deleted).toEqual({ ok: true, value: undefined });
	});
});
