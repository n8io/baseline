import { describe, expect, it } from "vitest";
import { authnServerLoggerDefault } from "./authn-server-logger-default.ts";

describe("authn logger default", () => {
	it("returns one working logger on every call", () => {
		const first = authnServerLoggerDefault();

		expect(first.info).toBeTypeOf("function");
		expect(authnServerLoggerDefault()).toBe(first);
	});
});
