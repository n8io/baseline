import type { Foo } from "../../domain/foo.ts";

// Data for the list cases of the repository contract (foo-repository.contract.ts).

const day = (n: number): Date => new Date(Date.UTC(2026, 0, n, 0, 0, 0, 0));

// model-create-start: name
// Mixed case: byte order (COLLATE "C") differs from a locale's.
const names = [
	"Delta",
	"alpha",
	"Charlie",
	"bravo",
	"Echo",
	"Foxtrot",
	"golf",
	"Hotel",
];
// model-create-end: name

// Ties on createdAt and on updatedAt, and some foos tie on both: the id decides there.
export const fooRepositoryTestListTied: readonly Partial<Foo>[] = [
	0, 1, 2, 3, 4, 5, 6, 7,
].map((index) => ({
	createdAt: day(index % 2),
	updatedAt: day(index % 3),
	// model-create-start: name
	name: names[index] ?? "",
	// model-create-end: name
}));

// Where a foo holds each sort field, written apart from the adapters on purpose.
export const fooRepositoryTestListValues = {
	createdAt: (foo: Foo) => foo.createdAt.toISOString(),
	// model-create-start: name
	name: (foo: Foo) => foo.name,
	// model-create-end: name
	updatedAt: (foo: Foo) => foo.updatedAt.toISOString(),
};

// Sorts of two and three fields, mixed directions included.
export const fooRepositoryTestListOrders: readonly (readonly string[])[] = [
	// The id breaks the tie on both, and runs as the last sort does.
	["createdAt", "updatedAt"],
	["-createdAt", "updatedAt"],
	["createdAt", "-updatedAt"],
	["-createdAt", "-updatedAt"],
	// model-create-start: name
	["-updatedAt", "name"],
	["name", "-createdAt"],
	["createdAt", "-name"],
	["-createdAt", "updatedAt", "-name"],
	["name", "createdAt", "updatedAt"],
	["updatedAt", "-name", "createdAt"],
	["-name", "-createdAt", "-updatedAt"],
	["-updatedAt", "createdAt", "-name"],
	// model-create-end: name
];

const encode = (value: unknown): string =>
	Buffer.from(JSON.stringify(value)).toString("base64url");

// Cursors that no list wrote, for the sorts `["updatedAt", "-createdAt"]`: each reads as the first
// page. `id` is a real foo's.
export const fooRepositoryTestListHostile = (id: string | undefined) => {
	const kinds = ["date", "date"];
	const sort = ["updatedAt", "-createdAt"];
	const day1 = "2026-01-01T00:00:00.000Z";
	const values = [day1, day1];
	return [
		"not base64 !!",
		"====",
		Buffer.from("{").toString("base64url"),
		encode(null),
		encode([id, kinds, sort, values]),
		encode({ id, kinds, sort, values: [day1] }),
		encode({ id, kinds, sort, values: [...values, "extra"] }),
		encode({ id, kinds: ["date"], sort, values: [day1] }),
		encode({ id, kinds: ["text", "date"], sort, values: ["Alpha", day1] }),
		encode({ id, kinds: ["date", "integer"], sort, values: [day1, 1] }),
		encode({ id, kinds, sort, values: [1, day1] }),
		encode({ id, kinds, sort, values: [{ $gt: "" }, day1] }),
		encode({ id, kinds, sort, values: [day1, "2026-02-30T00:00:00.000Z"] }),
		encode({ id, kinds, sort, values: [day1, "'); DROP TABLE foo; --"] }),
		encode({ id: "foo_x", kinds, sort, values }),
		encode({ id: "customer_x", kinds, sort, values }),
		encode({ id: `${id}'; DROP TABLE foo; --`, kinds, sort, values }),
	];
};

// model-create-start: name
// The same for the sorts `["name", "-createdAt"]`, a text and a date.
export const fooRepositoryTestListHostileName = (id: string | undefined) => {
	const kinds = ["text", "date"];
	const sort = ["name", "-createdAt"];
	const day1 = "2026-01-01T00:00:00.000Z";
	return [
		encode({ id, kinds: ["date", "text"], sort, values: [day1, "Alpha"] }),
		encode({ id, kinds, sort, values: [1, day1] }),
		encode({ id, kinds, sort, values: ["Alpha", 1] }),
		encode({ id, kinds, sort, values: ["Al\0pha", day1] }),
	];
};
// model-create-end: name
