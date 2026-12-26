import { describe, expect, it } from "vitest";
import { authnState } from "./authn-state.ts";
import {
	authnTestMemoryOptions,
	authnTestOrigin,
} from "./authn-test-helpers.ts";
import { authnTestServerCreate } from "./authn-test-server.ts";
import type { Actor } from "./index.ts";
import { authnTestBearerCreate } from "./testing.ts";

const admin: Actor = {
	id: "dev-admin",
	kind: "user",
	scopes: ["foo:delete", "foo:update"],
};

describe("authnTestBearerCreate", () => {
	it("gives a route test an Authn and a bearer token for any Actor", async () => {
		const { authn, tokenFor } = await authnTestBearerCreate({
			actorFromClaims: authnTestMemoryOptions.actorFromClaims,
		});

		expect(
			await authnState(authn, "test").verify(await tokenFor(admin)),
		).toMatchObject({ actor: admin, status: "valid" });
	});

	it("makes its own secret, so its tokens fit no other Authn", async () => {
		const { tokenFor } = await authnTestBearerCreate({
			actorFromClaims: authnTestMemoryOptions.actorFromClaims,
		});
		const { app } = await authnTestServerCreate();
		const res = await app.request(
			new URL("/api/v1/whoami", authnTestOrigin).href,
			{
				headers: { Authorization: `Bearer ${await tokenFor(admin)}` },
			},
		);

		expect(res.status).toBe(401);
	});

	it("makes a fresh secret each time", async () => {
		const first = await authnTestBearerCreate({
			actorFromClaims: authnTestMemoryOptions.actorFromClaims,
		});
		const second = await authnTestBearerCreate({
			actorFromClaims: authnTestMemoryOptions.actorFromClaims,
		});

		expect(
			await authnState(second.authn, "test").verify(
				await first.tokenFor(admin),
			),
		).toStrictEqual({ status: "invalid" });
	});

	it("runs the Project's actorLookup when given one", async () => {
		const { authn, tokenFor } = await authnTestBearerCreate({
			actorFromClaims: authnTestMemoryOptions.actorFromClaims,
			actorLookup: async ({ actor, issuer }) => ({
				...actor,
				id: `${issuer}${actor.id}`,
			}),
		});
		const token = await tokenFor({ id: "u1", kind: "user", scopes: [] });

		expect(await authnState(authn, "test").verify(token)).toMatchObject({
			actor: { id: "memory://u1" },
		});
	});
});
