import { describe, expect, it } from "vitest";
import { servicesUpArgsCreate } from "./services-up-args.ts";

const wait = ["up", "-d", "--wait", "--wait-timeout", "120"];

describe("servicesUpArgsCreate", () => {
	it("starts every service the tests need on a developer's machine", () => {
		expect(servicesUpArgsCreate(null)).toEqual([
			"--profile",
			"flipt",
			"--profile",
			"integration",
			...wait,
		]);
	});

	it("starts only the services with the integration profile in CI, which runs the others itself", () => {
		const config = JSON.stringify({
			services: {
				postgres: {},
				search: { profiles: ["telemetry"] },
				storage: { profiles: ["integration"] },
			},
		});
		expect(servicesUpArgsCreate(config)).toEqual([
			"--profile",
			"integration",
			...wait,
			"--no-deps",
			"storage",
		]);
	});

	it("starts nothing in CI when no service has the integration profile", () => {
		expect(servicesUpArgsCreate('{"services":{"postgres":{}}}')).toBeNull();
		expect(servicesUpArgsCreate("{}")).toBeNull();
	});
});
