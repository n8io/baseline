import type { Actor } from "@n8io/baseline-authn";
import { describe, expect, it } from "vitest";
import { fooPortsMemoryCreate } from "../adapters/outbound/foo-ports.memory.ts";
import { fooInputNth } from "../testing/foo-input.ts";
import { fooUseCasesCreate } from "./foo-use-cases.ts";

// The Events the Schedule's Use case publishes; the queue piece owns this file.
const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const system: Actor = { id: "system", kind: "client", scopes: [] };

describe("fooStaleArchive Events", () => {
	it("publishes foo.updated for each foo it archives, in id order, and none for a repeat", async () => {
		const { clock, ports, state } = fooPortsMemoryCreate();
		const useCases = fooUseCasesCreate(ports);
		// Ids are random and the memory repository returns foos in creation order, so keep creating until
		// that order is not id order: only then does a missing sort show.
		const created: string[] = [];
		while (
			created.length < 2 ||
			created.join() === [...created].sort().join()
		) {
			const foo = await useCases.fooCreate(owner, fooInputNth(created.length));
			if (!foo.ok) throw new Error("setup failed");
			created.push(foo.value.id);
		}
		state.published.length = 0;
		clock.set(new Date(clock.now().getTime() + 60 * 24 * 60 * 60 * 1000));

		await useCases.fooStaleArchive(system);
		const archived = state.published.splice(0);
		await useCases.fooStaleArchive(system);

		const ids = [...created].sort();
		expect(archived).toEqual(
			ids.map((id) => ({
				data: { fooId: id },
				key: id,
				name: "foo.updated",
			})),
		);
		expect(state.published).toEqual([]);
	});
});
