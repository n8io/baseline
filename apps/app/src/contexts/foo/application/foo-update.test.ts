import { isDeepStrictEqual } from "node:util";
import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { clockMemoryCreate } from "../../../clock.ts";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import {
	FooForbiddenError,
	FooNameTakenError,
	FooNotFoundError,
} from "../domain/errors.ts";
import type { Foo } from "../domain/foo.ts";
import { fooInput, fooInputOther } from "../testing/foo-input.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const stranger: Actor = { id: "other", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

const setup = async () => {
	const clock = clockMemoryCreate();
	const { useCases } = contextsCreate({ ...connections, clock }).fooContext;
	const created = await useCases.fooCreate(owner, fooInput);
	if (!created.ok) throw created.error;
	return { clock, foo: created.value, useCases };
};

describe("fooUpdate", () => {
	it("lets the owner change it, and the next get reads the change", async () => {
		const { foo, useCases } = await setup();

		const result = await useCases.fooUpdate(owner, {
			fooId: foo.id,
			...fooInputOther,
		});

		expect(result).toEqual({
			ok: true,
			value: expect.objectContaining({ id: foo.id, ...fooInputOther }),
		});
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual({
			ok: true,
			value: expect.objectContaining(fooInputOther),
		});
	});

	it("stamps updatedAt from the clock", async () => {
		const { clock, foo, useCases } = await setup();
		clock.advance(60_000);

		const result = await useCases.fooUpdate(owner, {
			fooId: foo.id,
			...fooInputOther,
		});

		expect(result).toEqual({
			ok: true,
			value: {
				...foo,
				...fooInputOther,
				updatedAt: new Date(foo.createdAt.getTime() + 60_000),
			},
		});
	});

	it("answers FooNotFoundError after a delete (memory transactions run one at a time)", async () => {
		const { foo, useCases } = await setup();

		const [deleted, updated] = await Promise.all([
			useCases.fooDelete(owner, { fooId: foo.id }),
			useCases.fooUpdate(owner, { fooId: foo.id, ...fooInputOther }),
		]);

		expect(deleted.ok).toBe(true);
		expect(updated).toEqual(err(new FooNotFoundError(foo.id)));
	});

	it("answers a stranger FooNotFoundError, and changes nothing", async () => {
		const { foo, useCases } = await setup();

		expect(
			await useCases.fooUpdate(stranger, {
				fooId: foo.id,
				...fooInputOther,
			}),
		).toEqual(err(new FooNotFoundError(foo.id)));
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual(ok(foo));
	});

	it("forbids a holder of foo:delete, and changes nothing", async () => {
		const { foo, useCases } = await setup();
		const reader = { ...stranger, scopes: ["foo:delete"] };

		expect(
			await useCases.fooUpdate(reader, {
				fooId: foo.id,
				...fooInputOther,
			}),
		).toEqual(err(expect.any(FooForbiddenError)));
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual(ok(foo));
	});

	it("lets a holder of foo:update change it", async () => {
		const { foo, useCases } = await setup();
		const result = await useCases.fooUpdate(
			{ ...stranger, scopes: ["foo:update"] },
			{ fooId: foo.id, ...fooInputOther },
		);

		expect(result.ok).toBe(true);
	});

	it("returns FooNotFoundError for an unknown id", async () => {
		const { useCases } = await setup();
		const result = await useCases.fooUpdate(owner, {
			fooId: idCreate("foo"),
			...fooInputOther,
		});

		expect(result).toEqual(err(expect.any(FooNotFoundError)));
	});

	it("returns FooNameTakenError when another foo has the name, and keeps the old name", async () => {
		const { foo, useCases } = await setup();
		await useCases.fooCreate(owner, fooInputOther);

		const result = await useCases.fooUpdate(owner, {
			fooId: foo.id,
			...fooInputOther,
		});

		expect(result).toEqual(err(expect.any(FooNameTakenError)));
		expect(await useCases.fooGet(owner, { fooId: foo.id })).toEqual({
			ok: true,
			value: foo,
		});
	});

	it("changes it only when the precondition holds, and otherwise keeps it", async () => {
		const { foo, useCases } = await setup();

		const refused = await useCases.fooUpdate(owner, {
			fooId: foo.id,
			...fooInputOther,
			precondition: () => false,
		});
		const kept = await useCases.fooGet(owner, { fooId: foo.id });
		const held = await useCases.fooUpdate(owner, {
			fooId: foo.id,
			...fooInputOther,
			precondition: (locked) => isDeepStrictEqual(locked, foo),
		});

		expect(refused).toEqual(
			err(expect.objectContaining({ type: "FooPreconditionFailed" })),
		);
		expect(kept).toEqual({ ok: true, value: foo });
		expect(held).toEqual({
			ok: true,
			value: expect.objectContaining(fooInputOther),
		});
	});

	it("tests the precondition on the locked foo: of two writes that read the same foo, one loses", async () => {
		const { foo, useCases } = await setup();
		const precondition = (locked: Foo) => isDeepStrictEqual(locked, foo);

		const [first, second] = await Promise.all([
			useCases.fooUpdate(owner, {
				fooId: foo.id,
				...fooInputOther,
				precondition,
			}),
			useCases.fooUpdate(owner, {
				fooId: foo.id,
				...fooInputOther,
				precondition,
			}),
		]);

		expect(first.ok).toBe(true);
		expect(second).toEqual(
			err(expect.objectContaining({ type: "FooPreconditionFailed" })),
		);
	});
});
