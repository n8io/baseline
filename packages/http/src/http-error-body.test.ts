import { describe, expect, it } from "vitest";
import { httpErrorBodyCreate } from "./http-error-body.ts";
import { httpProblemHeaders } from "./http-problem.ts";

describe("httpErrorBodyCreate", () => {
	it("returns status, the reason phrase as title and the error's type as code, never its message", () => {
		const error = Object.assign(new Error("canary@example.com is taken"), {
			type: "FooNameTaken",
		});

		expect(httpErrorBodyCreate(error, 409)).toStrictEqual({
			code: "FooNameTaken",
			status: 409,
			title: "Conflict",
			type: "urn:baseline:problem:foo-name-taken",
		});
		expect(httpProblemHeaders).toStrictEqual({
			"Content-Type": "application/problem+json",
		});
	});

	it("adds a Project's extension members, which never replace a standard member", () => {
		const body = httpErrorBodyCreate(
			{
				extensions: {
					code: "Forged",
					field: "email",
					instance: "urn:forged",
					status: 200,
					traceId: "forged",
				},
				type: "EmailTaken",
			},
			409,
		);

		expect(body).toStrictEqual({
			code: "EmailTaken",
			field: "email",
			status: 409,
			title: "Conflict",
			type: "urn:baseline:problem:email-taken",
		});
	});

	it("answers the same body when extensions is null or left out", () => {
		expect(
			httpErrorBodyCreate({ extensions: null, type: "EmailTaken" }, 409),
		).toStrictEqual(httpErrorBodyCreate({ type: "EmailTaken" }, 409));
	});
});
