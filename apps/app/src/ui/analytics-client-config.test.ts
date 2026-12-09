import { describe, expect, it } from "vitest";
import { analyticsClientConfigGet } from "./analytics-client-config.ts";

const actor = { id: "a1", kind: "user", scopes: [] } as const;
const settings = { clientId: "c1" };

describe("analyticsClientConfigGet", () => {
	it("holds the Actor's id and the public settings as they are", () => {
		expect(analyticsClientConfigGet({ actor, settings })).toEqual({
			actorId: "a1",
			settings,
		});
	});

	it.each([
		["no settings", { actor, settings: null }],
		["undefined settings", { actor, settings: undefined }],
		["no Actor", { actor: undefined, settings }],
	])("is null with %s", (_name, input) => {
		expect(analyticsClientConfigGet(input)).toBeNull();
	});
});
