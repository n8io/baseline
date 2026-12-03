import { z } from "zod";

// A sort as a client writes it: a field for ascending, `-field` for descending.
export type SortListValue<F extends string> = F | `-${F}`;

type SortListEnum<F extends string> = z.ZodEnum<{
	[V in SortListValue<F>]: V;
}>;

const descendingIs = (value: string): boolean => value.startsWith("-");

const fieldOf = (value: string): string =>
	descendingIs(value) ? value.slice(1) : value;

/**
 * The schema of a list's `sort`: an ordered list of `field` or `-field`, each from `fields`, the
 * first the primary sort. At least one, at most one per field, and no field twice (`name` and
 * `-name` together are a 400). Left out, it is `fallback`. An unknown value is refused here, so no
 * sort text ever reaches a repository: it holds only members of `fields`.
 */
export const sortListSchemaCreate = <const F extends string>({
	fallback,
	fields,
}: {
	fallback: readonly SortListValue<F>[];
	fields: readonly [F, ...F[]];
}): z.ZodDefault<z.ZodArray<SortListEnum<F>>> => {
	const values = fields.flatMap((field): SortListValue<F>[] => [
		field,
		`-${field}`,
	]);
	const schema = z
		.array(z.enum(values))
		.min(1)
		.max(fields.length)
		.refine(
			(sort) => new Set(sort.map(fieldOf)).size === sort.length,
			"A field may appear once in a sort",
		)
		.meta({
			description: `Fields to sort by, the first most important. Prefix a field with - for descending. Each field once. One or more of: ${fields.join(", ")}.`,
		});
	// The cast only tells TypeScript what it cannot reduce for a generic `F`: the enum is built
	// from `fields`, so its members are exactly the `SortListValue<F>` the fallback holds.
	return schema.default([...fallback] as z.input<typeof schema>);
};

/**
 * One sort split into its field and direction. `fields` is the list the schema was made from; the
 * field comes back as one of them, found in it, never the sort's text. Throws a TypeError when
 * the sort names none of them, which the schema already refused.
 */
export const sortListParse = <const F extends string>(
	value: string,
	fields: readonly F[],
): { descending: boolean; field: F } => {
	const bare = fieldOf(value);
	const field = fields.find((candidate) => candidate === bare);
	if (field === undefined) {
		throw new TypeError(
			`sortListParse: ${bare} is none of ${fields.join(", ")}`,
		);
	}
	return { descending: descendingIs(value), field };
};
