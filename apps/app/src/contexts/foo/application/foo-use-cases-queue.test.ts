import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { describe, expect, it } from "vitest";
import { fooPortsMemoryCreate } from "../adapters/outbound/foo-ports.memory.ts";
import { fooUseCasesCreate } from "./foo-use-cases.ts";

// The Events each change publishes in its transaction; the queue piece owns this file.
const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const stranger: Actor = { id: "other", kind: "user", scopes: [] };

const setup = async () => {
	const { clock, ports, state } = fooPortsMemoryCreate();
	const useCases = fooUseCasesCreate(ports);
	const created = await useCases.fooCreate(owner, { name: "alpha" });
	if (!created.ok) throw created.error;
	state.published.length = 0;
	return { clock, foo: created.value, state, useCases };
};

describe("foo Events", () => {
	it("publishes foo.updated with the foo's id as its key when a rename commits", async () => {
		const { foo, state, useCases } = await setup();

		await useCases.fooUpdate(owner, { fooId: foo.id, name: "beta" });

		expect(state.published).toEqual([
			{ data: { fooId: foo.id }, key: foo.id, name: "foo.updated" },
		]);
	});

	it("publishes foo.deleted when a delete commits", async () => {
		const { foo, state, useCases } = await setup();

		await useCases.fooDelete(owner, { fooId: foo.id });

		expect(state.published).toEqual([
			{ data: { fooId: foo.id }, key: foo.id, name: "foo.deleted" },
		]);
	});

	it("publishes nothing when the change is refused or names no foo", async () => {
		const { foo, state, useCases } = await setup();

		await useCases.fooUpdate(stranger, { fooId: foo.id, name: "beta" });
		await useCases.fooUpdate(owner, { fooId: idCreate("foo"), name: "beta" });
		await useCases.fooDelete(stranger, { fooId: foo.id });

		expect(state.published).toEqual([]);
	});

	// model-create-start: schedule
	it("publishes foo.updated for each foo the Schedule archives", async () => {
		const { clock, foo, state, useCases } = await setup();
		clock.set(new Date(clock.now().getTime() + 60 * 24 * 60 * 60 * 1000));

		await useCases.fooStaleArchive(stranger);

		expect(state.published).toEqual([
			{ data: { fooId: foo.id }, key: foo.id, name: "foo.updated" },
		]);
	});
	// model-create-end: schedule
});
