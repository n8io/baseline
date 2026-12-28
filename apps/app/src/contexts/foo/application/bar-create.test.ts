import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { clockMemoryCreate } from "../../../clock.ts";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { fooPortsMemoryCreate } from "../adapters/outbound/foo-ports.memory.ts";
import { barPerFooMax } from "../domain/bar.ts";
import {
	BarCapError,
	FooForbiddenError,
	FooNotFoundError,
} from "../domain/errors.ts";
import { fooInput } from "../testing/foo-input.ts";
import { barCreate } from "./bar-create.ts";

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

describe("barCreate", () => {
	it("adds a bar to the owner's foo, and the foo's list shows it", async () => {
		const { clock, foo, useCases } = await setup();

		const result = await useCases.barCreate(owner, {
			fooId: foo.id,
			text: "first",
		});

		const bar = {
			createdAt: clock.now(),
			createdBy: owner.id,
			fooId: foo.id,
			id: expect.stringMatching(/^bar_/),
			text: "first",
		};
		expect(result).toEqual(ok(bar));
		expect(await useCases.barList(owner, { fooId: foo.id, limit: 50 })).toEqual(
			ok({ items: [bar], nextCursor: null }),
		);
	});

	it("lets a holder of foo:update add one", async () => {
		const { foo, useCases } = await setup();
		const result = await useCases.barCreate(
			{ ...stranger, scopes: ["foo:update"] },
			{ fooId: foo.id, text: "first" },
		);

		expect(result.ok).toBe(true);
	});

	it("hides the foo from a stranger and adds nothing", async () => {
		const { foo, useCases } = await setup();
		const result = await useCases.barCreate(stranger, {
			fooId: foo.id,
			text: "first",
		});

		expect(result).toEqual(err(expect.any(FooNotFoundError)));
		expect(await useCases.barList(owner, { fooId: foo.id, limit: 50 })).toEqual(
			ok({ items: [], nextCursor: null }),
		);
	});

	it("forbids a reader without write and adds nothing", async () => {
		const { foo, useCases } = await setup();
		const result = await useCases.barCreate(
			{ ...stranger, scopes: ["foo:read"] },
			{ fooId: foo.id, text: "first" },
		);

		expect(result).toEqual(err(expect.any(FooForbiddenError)));
		expect(await useCases.barList(owner, { fooId: foo.id, limit: 50 })).toEqual(
			ok({ items: [], nextCursor: null }),
		);
	});

	it("returns FooNotFoundError for a foo that does not exist", async () => {
		const { useCases } = await setup();
		const result = await useCases.barCreate(owner, {
			fooId: idCreate("foo"),
			text: "first",
		});

		expect(result).toEqual(err(expect.any(FooNotFoundError)));
	});
});

describe("barCreate cap", () => {
	// Bars go straight into the committed state: a thousand creates would test the clone, not the cap.
	const seeded = async (count: number) => {
		const { ports, state } = fooPortsMemoryCreate();
		const foo = {
			archivedAt: null,
			createdAt: ports.fooClock.now(),
			createdBy: owner.id,
			id: idCreate("foo"),
			name: "alpha",
			updatedAt: ports.fooClock.now(),
		};
		state.foos.set(foo.id, foo);
		for (let n = 0; n < count; n += 1) {
			const id = idCreate("bar");
			state.bars.set(id, {
				createdAt: foo.createdAt,
				createdBy: owner.id,
				fooId: foo.id,
				id,
				text: `bar ${n}`,
			});
		}
		return { create: barCreate(ports), foo, state };
	};

	it("adds the last allowed bar", async () => {
		const { create, foo, state } = await seeded(barPerFooMax - 1);

		const result = await create(owner, { fooId: foo.id, text: "last" });

		expect(result.ok).toBe(true);
		expect(state.bars.size).toBe(barPerFooMax);
	});

	it("returns BarCapError for one more, and adds nothing", async () => {
		const { create, foo, state } = await seeded(barPerFooMax);

		const result = await create(owner, { fooId: foo.id, text: "one too many" });

		expect(result).toEqual(
			err(new BarCapError({ fooId: foo.id, max: barPerFooMax })),
		);
		expect(state.bars.size).toBe(barPerFooMax);
	});

	it("counts only the foo's own bars", async () => {
		const { create, foo, state } = await seeded(barPerFooMax);
		const other = { ...foo, id: idCreate("foo"), name: "beta" };
		state.foos.set(other.id, other);

		expect((await create(owner, { fooId: other.id, text: "fits" })).ok).toBe(
			true,
		);
	});
});
