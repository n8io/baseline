import { authnMemoryTokenFetch } from "@n8io/baseline-authn";
import { describe, expect, it } from "vitest";
import {
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

describe("the memory issuer in the production build", () => {
	it(
		"offers a sign-in button for every dev user",
		async () => {
			await using server = await productionServerStart({
				databaseUrl: "memory://",
			});

			const html = await (
				await fetch(new URL("/auth/sign-in", server.url).href)
			).text();

			expect(html).toContain("Dev user");
			expect(html).toContain("Dev admin");
		},
		productionServerBootMs,
	);

	it(
		"gives the dev client a token the API accepts",
		async () => {
			await using server = await productionServerStart({
				databaseUrl: "memory://",
			});

			const { authorization } = await authnMemoryTokenFetch({
				clientId: "dev-client",
				baseUrl: server.url,
			});
			const authorized = await fetch(
				new URL("/api/v1/unknown", server.url).href,
				{
					headers: { authorization },
				},
			);
			const anonymous = await fetch(
				new URL("/api/v1/unknown", server.url).href,
			);
			await authorized.body?.cancel();
			await anonymous.body?.cancel();

			// A token passes the Actor check and reaches the router, which has no such route.
			expect(authorized.status).toBe(404);
			expect(anonymous.status).toBe(401);
		},
		productionServerBootMs,
	);
});
