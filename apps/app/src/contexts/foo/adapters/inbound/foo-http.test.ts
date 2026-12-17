import { describe, expect, it } from "vitest";
import { fooHttpEtagCreate } from "./foo-http.ts";

describe("fooHttpEtagCreate", () => {
	it("is a quoted strong tag that a repeat of the same body repeats", () => {
		const body = { archivedAt: null, name: "alpha" };

		expect(fooHttpEtagCreate(body)).toMatch(/^"[\w-]{43}"$/);
		expect(fooHttpEtagCreate({ ...body })).toBe(fooHttpEtagCreate(body));
	});

	it("changes with archivedAt alone, which the scheduled archive sets without touching updatedAt", () => {
		const body = { archivedAt: null, name: "alpha", updatedAt: "2026-01-01" };

		expect(fooHttpEtagCreate({ ...body, archivedAt: "2026-02-01" })).not.toBe(
			fooHttpEtagCreate(body),
		);
	});
});
