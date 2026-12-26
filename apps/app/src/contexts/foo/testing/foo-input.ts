import type { FooCreateInput } from "../domain/foo.ts";

// Valid input for tests that need a foo but do not care what it holds. The nth differs from the one
// before it in every field.
export const fooInputNth = (n: number): FooCreateInput => ({
	name: `foo ${n}`,
});
export const fooInput = fooInputNth(1);
export const fooInputOther = fooInputNth(2);

// The same input as the page's form posts it.
export const fooInputForm = (
	input: FooCreateInput,
): Record<string, string> => ({
	name: input.name,
});
