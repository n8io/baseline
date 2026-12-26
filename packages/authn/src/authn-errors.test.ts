import { describe, expect, it } from "vitest";
import {
	AuthnInvalidError,
	AuthnRefusedError,
	AuthnRequiredError,
} from "./authn-errors.ts";

describe("authn errors", () => {
	it("AuthnRequiredError answers 401 AuthnRequired", () => {
		const error = new AuthnRequiredError("no actor");

		expect(error).toBeInstanceOf(Error);
		expect(error.type).toBe("AuthnRequired");
		expect(error.httpStatus).toBe(401);
		expect(error.name).toBe("AuthnRequiredError");
		expect(error.message).toBe("no actor");
	});

	it("AuthnInvalidError answers 401 AuthnInvalid", () => {
		const error = new AuthnInvalidError("bad token");

		expect(error).toBeInstanceOf(Error);
		expect(error.type).toBe("AuthnInvalid");
		expect(error.httpStatus).toBe(401);
		expect(error.name).toBe("AuthnInvalidError");
		expect(error.message).toBe("bad token");
	});

	it("AuthnRefusedError answers 403 AuthnRefused", () => {
		const error = new AuthnRefusedError("turned away");

		expect(error.type).toBe("AuthnRefused");
		expect(error.httpStatus).toBe(403);
		expect(error.name).toBe("AuthnRefusedError");
	});
});
