import { describe, expect, it } from "vitest";
import {
	featureFlagsFliptContext,
	featureFlagsFliptContextEntityIdAnonymous,
} from "./feature-flags-flipt-context.ts";

describe("featureFlagsFliptContext", () => {
	it("takes the entity id from the entity kind and flattens every kind", () => {
		expect(
			featureFlagsFliptContext({
				context: {
					actor: { attributes: { admin: true, plan: "pro" }, id: "a1" },
					customer: { attributes: { seats: 4 }, id: "c1" },
				},
				entityKind: "customer",
			}),
		).toEqual({
			attributes: {
				"actor.admin": "true",
				"actor.id": "a1",
				"actor.plan": "pro",
				"customer.id": "c1",
				"customer.seats": "4",
			},
			entityId: "c1",
		});
	});

	it("uses the anonymous entity id without the kind, or with an empty id, since Flipt rejects an empty one", () => {
		expect(
			featureFlagsFliptContext({ context: {}, entityKind: "actor" }).entityId,
		).toBe(featureFlagsFliptContextEntityIdAnonymous);
		expect(
			featureFlagsFliptContext({
				context: { actor: { id: "" } },
				entityKind: "actor",
			}).entityId,
		).toBe("anonymous");
	});
});
