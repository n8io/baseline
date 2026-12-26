import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { err, ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { clockMemoryCreate } from "../../../clock.ts";
import { connectionsOpen } from "../../../connections.ts";
import { contextsCreate } from "../../../contexts.ts";
import { FooNotFoundError } from "../domain/errors.ts";
import { fooInput } from "../testing/foo-input.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const connections = await connectionsOpen({ role: "publisher" });

const setup = () => {
	const clock = clockMemoryCreate();
	const { useCases } = contextsCreate({ ...connections, clock }).fooContext;
	return { clock, useCases };
};

describe("barList", () => {
	it("lists a foo's bars oldest first, and only that foo's", async () => {
		const { clock, useCases } = setup();
		const [alpha, beta] = await Promise.all(
			["alpha", "beta"].map(async (name) => {
				const created = await useCases.fooCreate(owner, { name });
				if (!created.ok) throw created.error;
				return created.value;
			}),
		);
		if (!alpha || !beta) throw new Error("setup");
		for (const text of ["one", "two"]) {
			await useCases.barCreate(owner, { fooId: alpha.id, text });
			clock.advance(1000);
		}
		await useCases.barCreate(owner, { fooId: beta.id, text: "other" });

		const result = await useCases.barList(owner, {
			fooId: alpha.id,
			limit: 50,
		});

		expect(result.ok && result.value.items.map((bar) => bar.text)).toEqual([
			"one",
			"two",
		]);
	});

	it("pages through the bars with nextCursor, each bar once", async () => {
		const { clock, useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const fooId = created.value.id;
		// Two bars share a createdAt: the id breaks the tie, and no page may skip or repeat one.
		for (const text of ["1", "2", "3", "4", "5"]) {
			await useCases.barCreate(owner, { fooId, text });
			if (text !== "2" && text !== "4") clock.advance(1000);
		}
		const texts: string[] = [];
		const sizes: number[] = [];
		let cursor: string | undefined;
		// mutates: the page cursor, local to the test
		do {
			const page = await useCases.barList(owner, { cursor, fooId, limit: 2 });
			if (!page.ok) throw page.error;
			texts.push(...page.value.items.map((bar) => bar.text));
			sizes.push(page.value.items.length);
			cursor = page.value.nextCursor ?? undefined;
		} while (cursor);

		expect(sizes).toEqual([2, 2, 1]);
		// Oldest first; the two bars made at the same instant swap by id.
		expect(texts[0]).toBe("1");
		expect(texts.slice(1, 3).toSorted()).toEqual(["2", "3"]);
		expect(texts.slice(3).toSorted()).toEqual(["4", "5"]);
	});

	it("reads a cursor that is not a bar cursor as the first page", async () => {
		const { useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		await useCases.barCreate(owner, { fooId: created.value.id, text: "one" });

		const result = await useCases.barList(owner, {
			cursor: "not-a-cursor",
			fooId: created.value.id,
			limit: 2,
		});

		expect(result.ok && result.value.items.map((bar) => bar.text)).toEqual([
			"one",
		]);
	});

	it("answers an empty list for a foo with no bars", async () => {
		const { useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;

		expect(
			await useCases.barList(owner, { fooId: created.value.id, limit: 50 }),
		).toEqual(ok({ items: [], nextCursor: null }));
	});

	it("returns FooNotFoundError for a foo that does not exist", async () => {
		const { useCases } = setup();

		expect(
			await useCases.barList(owner, { fooId: idCreate("foo"), limit: 50 }),
		).toEqual(err(expect.any(FooNotFoundError)));
	});

	it("answers a person who may not read the foo as if it did not exist", async () => {
		const { useCases } = setup();
		const created = await useCases.fooCreate(owner, fooInput);
		if (!created.ok) throw created.error;
		const stranger: Actor = { id: "other", kind: "user", scopes: [] };

		expect(
			await useCases.barList(stranger, { fooId: created.value.id, limit: 50 }),
		).toEqual(err(expect.any(FooNotFoundError)));
	});
});
