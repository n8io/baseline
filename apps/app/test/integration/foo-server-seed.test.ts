import { authnMemoryTokenFetch } from "@n8io/baseline-authn";
import { describe, expect, it } from "vitest";
import {
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

const fooNames = async (appEnv: string): Promise<string[]> => {
	await using server = await productionServerStart({
		databaseUrl: "memory://",
		env: { APP_ENV: appEnv },
	});
	const { authorization } = await authnMemoryTokenFetch({
		clientId: "dev-client",
		baseUrl: server.url,
	});
	const res = await fetch(new URL("/api/v1/foos", server.url).href, {
		headers: { authorization },
	});
	const { items } = (await res.json()) as { items: { name: string }[] };
	return items.map((foo) => foo.name).sort();
};

describe("the Server's seeding", () => {
	it(
		"seeds a memory database at every development start",
		async () => {
			expect(await fooNames("development")).toEqual(["Alpha", "Beta", "Gamma"]);
		},
		productionServerBootMs,
	);

	it(
		"never seeds in test",
		async () => {
			expect(await fooNames("test")).toEqual([]);
		},
		productionServerBootMs,
	);
});
