import { describe, expect, it } from "vitest";
import { dockerfileSecretProblems } from "./dockerfile-secret-problems.ts";

// Reads and runs no file of the app: it checks Dockerfile text given here.
describe("dockerfileSecretProblems", () => {
	it.each([
		[
			"a build secret mounted by id",
			"RUN --mount=type=secret,id=sentry_token sentry-cli sourcemaps upload",
		],
		["a plain build", "RUN pnpm install --frozen-lockfile"],
	])("accepts %s", (_name, text) => {
		expect(dockerfileSecretProblems(text)).toEqual([]);
	});

	it.each([
		["a secret mount with no id", "RUN --mount=type=secret pnpm build", "id"],
		[
			"an npm token written to .npmrc",
			"RUN echo //r/:_authToken=x > .npmrc",
			"_authToken",
		],
		["a secret passed as an ARG", "ARG SENTRY_TOKEN", "ARG"],
		["a secret passed as an ENV", "ENV DB_PASSWORD=x", "ENV"],
	])("refuses %s", (_name, text, reason) => {
		expect(dockerfileSecretProblems(text).join("\n")).toContain(reason);
	});
});
