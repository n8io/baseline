import { expect } from "vitest";

/** Expects a `Set-Cookie` line to be the flow cookie: 10 minutes, at `/auth/callback`, HttpOnly, Secure and SameSite=Lax. */
export const authnServerTestFlowCookieExpect = (
	line: string | undefined,
): void => {
	expect(line).toContain("Max-Age=600");
	expect(line).toContain("Path=/auth/callback");
	expect(line).toContain("HttpOnly");
	expect(line).toContain("Secure");
	expect(line).toContain("SameSite=Lax");
};
