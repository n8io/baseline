import type {
	ModelField,
	ModelFieldKind,
} from "./model-create-fields-parse.ts";

// The Seed of a Model made with fields, whole: Foo's finds its rows by their unique name, and
// these have none. In foo's names, before the rename.

const examples: Record<ModelFieldKind, readonly [string, string, string]> = {
	boolean: ["true", "false", "true"],
	date: ['"2026-01-01"', '"2026-01-02"', '"2026-01-03"'],
	number: ["1", "2", "3"],
	text: ['"Alpha"', '"Beta"', '"Gamma"'],
};

export const modelFieldsSeed = (fields: readonly ModelField[]): string => {
	const input = (index: 0 | 1 | 2) =>
		`\t{ ${fields.map((f) => `${f.name}: ${examples[f.kind][index]}`).join(", ")} },`;
	return `import type { Actor } from "@n8io/baseline-authn";
import type { FooUseCases } from "../../application/foo-use-cases.ts";
import { type Foo, type FooCreateInput, FooListInput } from "../../domain/foo.ts";

const fooExamples: readonly FooCreateInput[] = [
${input(0)}
${input(1)}
${input(2)}
];

// Three foos for local development. It creates only as many as are missing, so it changes nothing
// in a seeded database, and the result is always three foos, oldest first, for a later seed that
// needs their ids.
export const fooSeed = async (u: FooUseCases, actor: Actor): Promise<Foo[]> => {
	const list = await u.fooList(
		actor,
		FooListInput.parse({ limit: fooExamples.length, sort: ["createdAt"] }),
	);
	if (!list.ok) throw new Error("fooList never fails");
	const foos: Foo[] = [...list.value.items];
	for (const input of fooExamples.slice(foos.length)) {
		const created = await u.fooCreate(actor, input);
		if (!created.ok) throw new Error("fooCreate never fails");
		foos.push(created.value);
	}
	return foos;
};
`;
};

export const modelFieldsSeedTest = `import type { Actor } from "@n8io/baseline-authn";
import { describe, expect, it } from "vitest";
import { connectionsOpen } from "../../../../connections.ts";
import { contextsCreate } from "../../../../contexts.ts";
import { FooListInput, fooScopes } from "../../domain/foo.ts";
import { fooInput } from "../../testing/foo-input.ts";
import { fooSeed } from "./foo-seed.ts";

// As src/seed.ts runs it: it holds every scope, so it finds a foo someone else created.
const actor: Actor = { id: "dev-seed", kind: "client", scopes: [...fooScopes] };
const connections = await connectionsOpen({ role: "publisher" });

const setup = () => {
	const { useCases } = contextsCreate(connections).fooContext;
	const total = async () => {
		const list = await useCases.fooList(
			actor,
			FooListInput.parse({ count: true }),
		);
		return list.ok ? list.value.total : undefined;
	};
	return { seed: () => fooSeed(useCases, actor), total, useCases };
};

describe("fooSeed", () => {
	it("creates three foos as the given actor and returns them", async () => {
		const { seed, total } = setup();

		const seeded = await seed();

		expect(seeded.map((foo) => foo.createdBy)).toEqual(
			Array.from({ length: 3 }, () => "dev-seed"),
		);
		expect(await total()).toBe(3);
	});

	it("tops up a half-seeded database and returns the existing row as it is", async () => {
		const { seed, total, useCases } = setup();
		const mine = await useCases.fooCreate(
			{ ...actor, id: "someone-else" },
			fooInput,
		);
		if (!mine.ok) throw new Error("fooCreate never fails");

		const seeded = await seed();

		expect(seeded).toHaveLength(3);
		expect(seeded).toContainEqual(mine.value);
		expect(await total()).toBe(3);
	});

	it("changes nothing in a seeded database and returns the same foos", async () => {
		const { seed, total } = setup();
		const first = await seed();

		const second = await seed();

		expect(new Set(second)).toEqual(new Set(first));
		expect(await total()).toBe(3);
	});
});
`;
