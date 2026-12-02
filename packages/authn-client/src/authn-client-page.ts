import { type Actor, authnRequestUrlPagePath } from "@n8io/baseline-authn";
import { type RouterContextProvider, redirectDocument } from "react-router";
import { actorContext } from "./actor-context.ts";

/**
 * The signed-in Actor of a loader or action (pass its args); throws a document redirect to
 * `/auth/sign-in?returnTo=<this page>` when there is none.
 */
export const authnClientPageActorRequire = (args: {
	context: Readonly<RouterContextProvider>;
	request: Request;
}): Actor => {
	const actor = args.context.get(actorContext);
	if (actor !== undefined) return actor;
	const returnTo = authnRequestUrlPagePath(new URL(args.request.url));
	throw redirectDocument(
		`/auth/sign-in?returnTo=${encodeURIComponent(returnTo)}`,
	);
};
