import type { Actor } from "@n8io/baseline-authn";
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { actorContext } from "./actor-context.ts";
import { authnClientPageActorRequire } from "./authn-client-page.ts";

const actor: Actor = { id: "user_1", kind: "user", scopes: [] };

const routerArgs = (value: Actor | undefined, url: string) => ({
	context: new RouterContextProvider(new Map([[actorContext, value]])),
	request: new Request(url),
});

describe("authnClientPageActorRequire", () => {
	it("returns the actor from actorContext", () => {
		expect(
			authnClientPageActorRequire(routerArgs(actor, "https://app.test/foos")),
		).toStrictEqual(actor);
	});

	it("throws a document redirect to sign-in with this page as returnTo", () => {
		let thrown: unknown;
		try {
			authnClientPageActorRequire(
				routerArgs(undefined, "https://app.test/foos/foo_1?tab=2"),
			);
		} catch (error) {
			thrown = error;
		}

		if (!(thrown instanceof Response))
			throw new TypeError("expected a Response");
		const res = thrown;
		expect(res.status).toBe(302);
		expect(res.headers.get("Location")).toBe(
			"/auth/sign-in?returnTo=%2Ffoos%2Ffoo_1%3Ftab%3D2",
		);
		expect(res.headers.get("X-Remix-Reload-Document")).toBe("true");
	});
});
