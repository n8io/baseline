import type { Foo } from "../../domain/foo.ts";

// Data for the list cases of the repository contract (foo-repository.contract.ts).

const day = (n: number): Date => new Date(Date.UTC(2026, 0, n, 0, 0, 0, 0));

// Ties on createdAt and on updatedAt, and some foos tie on both: the id decides there. Mixed-case
// names: byte order (COLLATE "C") differs from a locale's.
export const fooRepositoryTestListTied: readonly Pick<
	Foo,
	"createdAt" | "name" | "updatedAt"
>[] = [
	"Delta",
	"alpha",
	"Charlie",
	"bravo",
	"Echo",
	"Foxtrot",
	"golf",
	"Hotel",
].map((name, index) => ({
	createdAt: day(index % 2),
	name,
	updatedAt: day(index % 3),
}));

// Where a foo holds each sort field, written apart from the adapters on purpose.
export const fooRepositoryTestListValues = {
	createdAt: (foo: Foo) => foo.createdAt.toISOString(),
	name: (foo: Foo) => foo.name,
	updatedAt: (foo: Foo) => foo.updatedAt.toISOString(),
};

// Sorts of two and three fields, mixed directions included.
export const fooRepositoryTestListOrders: readonly (readonly string[])[] = [
	// The id breaks the tie on both, and runs as the last sort does.
	["createdAt", "updatedAt"],
	["-createdAt", "updatedAt"],
	["createdAt", "-updatedAt"],
	["-createdAt", "-updatedAt"],
	["-updatedAt", "name"],
	["name", "-createdAt"],
	["createdAt", "-name"],
	["-createdAt", "updatedAt", "-name"],
	["name", "createdAt", "updatedAt"],
	["updatedAt", "-name", "createdAt"],
	["-name", "-createdAt", "-updatedAt"],
	["-updatedAt", "createdAt", "-name"],
];

const encode = (value: unknown): string =>
	Buffer.from(JSON.stringify(value)).toString("base64url");

// Cursors that no list wrote, for the sorts `["name", "-createdAt"]` (a text and a date): each
// reads as the first page. `id` is a real foo's.
export const fooRepositoryTestListHostile = (id: string | undefined) => {
	const kinds = ["text", "date"];
	const sort = ["name", "-createdAt"];
	const values = ["Alpha", "2026-01-01T00:00:00.000Z"];
	return [
		"not base64 !!",
		"====",
		Buffer.from("{").toString("base64url"),
		encode(null),
		encode([id, kinds, sort, values]),
		encode({ id, kinds, sort, values: ["Alpha"] }),
		encode({ id, kinds, sort, values: [...values, "extra"] }),
		encode({ id, kinds: ["text"], sort, values: ["Alpha"] }),
		encode({
			id,
			kinds: ["date", "text"],
			sort,
			values: [values[1], values[0]],
		}),
		encode({ id, kinds: ["text", "integer"], sort, values: ["Alpha", 1] }),
		encode({ id, kinds, sort, values: [1, values[1]] }),
		encode({ id, kinds, sort, values: ["Alpha", 1] }),
		encode({ id, kinds, sort, values: [{ $gt: "" }, values[1]] }),
		encode({ id, kinds, sort, values: ["Al\0pha", values[1]] }),
		encode({ id, kinds, sort, values: ["Alpha", "2026-02-30T00:00:00.000Z"] }),
		encode({ id, kinds, sort, values: ["Alpha", "'); DROP TABLE foo; --"] }),
		encode({ id: "foo_x", kinds, sort, values }),
		encode({ id: "customer_x", kinds, sort, values }),
		encode({ id: `${id}'; DROP TABLE foo; --`, kinds, sort, values }),
	];
};
