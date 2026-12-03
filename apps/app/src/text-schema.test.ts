import { describe, expect, it } from "vitest";
import { textSchema } from "./text-schema.ts";

describe("textSchema", () => {
	it("accepts text, including other control characters", () => {
		expect(textSchema.safeParse("alpha\tbeta\n").success).toBe(true);
		expect(textSchema.safeParse("").success).toBe(true);
	});

	it("refuses a NUL anywhere in the text", () => {
		expect(textSchema.safeParse("\0").success).toBe(false);
		expect(textSchema.safeParse("a\0b").success).toBe(false);
		expect(textSchema.safeParse("ab\0").success).toBe(false);
	});

	it("takes length rules after it", () => {
		const schema = textSchema.trim().min(1).max(3);

		expect(schema.safeParse(" a ").success).toBe(true);
		expect(schema.safeParse("abcd").success).toBe(false);
		expect(schema.safeParse("a\0").success).toBe(false);
	});
});
