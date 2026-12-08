import { describe, expect, it } from "vitest";
import { analyticsClientConfigGet } from "./analytics-client-config.ts";

const actor = { id: "a1", kind: "user", scopes: [] } as const;
const settings = {
	apiUrl: "https://analytics.example.com/api",
	clientId: "c1",
};

describe("analyticsClientConfigGet", () => {
	it("holds the Actor's id and the public settings", () => {
		expect(analyticsClientConfigGet({ actor, settings })).toEqual({
			actorId: "a1",
			apiUrl: "https://analytics.example.com/api",
			clientId: "c1",
		});
	});

	it("has a null apiUrl for OpenPanel cloud", () => {
		expect(
			analyticsClientConfigGet({
				actor,
				settings: { apiUrl: "", clientId: "c1" },
			}),
		).toEqual({ actorId: "a1", apiUrl: null, clientId: "c1" });
	});

	it.each([
		["no settings", { actor, settings: null }],
		["an empty client ID", { actor, settings: { apiUrl: null, clientId: "" } }],
		["no Actor", { actor: undefined, settings }],
	])("is null with %s", (_name, input) => {
		expect(analyticsClientConfigGet(input)).toBeNull();
	});
});
