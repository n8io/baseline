import { describe, expect, it } from "vitest";
import { cliKebab } from "./cli-kebab.ts";

describe("cliKebab", () => {
	it("splits camelCase and snake_case", () => {
		expect(["invoiceLine", "client_id", "v2Items"].map(cliKebab)).toEqual([
			"invoice-line",
			"client-id",
			"v2-items",
		]);
	});
});
