import { type Actor, authnCreate } from "@n8io/baseline-authn";
import {
	authnCookieNames,
	authnCookieSeal,
	authnState,
} from "@n8io/baseline-authn/adapter";
import { authnTestTokenCreate } from "@n8io/baseline-authn/testing";
import { authnServerTestMemoryOptions } from "./authn-server-test-helpers.ts";

// What the tests below need so that "time passes" is a token that already lapsed, never a clock
// the code under test reads: they sign what the memory issuer of `authnServerTestMemoryOptions` would
// have signed, with an expiry of the caller's choosing. Every app with that secret accepts them.
const forgeAuthn = authnCreate(authnServerTestMemoryOptions);

/** Signs an access token as the memory issuer does, but expiring `expiresInSeconds` from now (negative: already expired). */
export const authnServerTestTokenForge = async ({
	actor,
	expiresInSeconds,
}: {
	actor: Actor;
	expiresInSeconds: number;
}): Promise<string> =>
	authnTestTokenCreate({ actor, authn: await forgeAuthn, expiresInSeconds });

/** A `Cookie` header value whose access cookie holds a token expiring `expiresInSeconds` from now; any other cookie in `keep` (a `Cookie` header value) stays. */
export const authnServerTestCookieForge = async ({
	actor,
	expiresInSeconds,
	keep = "",
}: {
	actor: Actor;
	expiresInSeconds: number;
	keep?: string;
}): Promise<string> => {
	const sealed = await authnCookieSeal({
		key: authnState(await forgeAuthn, "authnServerTestCookieForge").cookieKey,
		name: "access",
		value: await authnServerTestTokenForge({ actor, expiresInSeconds }),
	});
	const others = keep
		.split("; ")
		.filter(
			(pair) => pair !== "" && !pair.startsWith(`${authnCookieNames.access}=`),
		);
	return [`${authnCookieNames.access}=${sealed}`, ...others].join("; ");
};
