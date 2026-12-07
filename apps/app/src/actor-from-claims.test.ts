import { describe, expect, it } from "vitest";
import { actorFromClaims } from "./actor-from-claims.ts";

describe("actorFromClaims", () => {
	it("reads a user from sub and space-separated scope", () => {
		expect(
			actorFromClaims({
				client_id: "web",
				scope: "bar:read  bar:update",
				sub: "u1",
			}),
		).toEqual({ id: "u1", kind: "user", scopes: ["bar:read", "bar:update"] });
	});

	it("marks client-credentials tokens as clients", () => {
		expect(
			actorFromClaims({ gty: "client-credentials", sub: "svc@clients" }),
		).toEqual({
			id: "svc@clients",
			kind: "client",
			scopes: [],
		});
	});

	it.each([
		["client_id", { client_id: "svc" }],
		["azp", { azp: "svc" }],
	])("marks a token whose sub equals %s as a client", (_name, claims) => {
		expect(actorFromClaims({ ...claims, sub: "svc" }).kind).toBe("client");
	});

	it("accepts scope as an array and ignores other types", () => {
		expect(actorFromClaims({ scope: ["a", 1, "b"], sub: "u1" }).scopes).toEqual(
			["a", "b"],
		);
		expect(actorFromClaims({ scope: 42, sub: "u1" }).scopes).toEqual([]);
	});

	it.each([{}, { sub: "" }, { sub: 7 }])(
		"throws without a string sub: %j",
		(claims) => {
			expect(() => actorFromClaims(claims)).toThrow(
				"The token has no sub claim",
			);
		},
	);
});
