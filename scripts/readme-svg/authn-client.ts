// The authn-client README's diagram: a loader reads the Actor the Server put in the load context,
// sends the browser to sign-in without one, and the browser middleware refreshes a token about to lapse.
import { lanesDocument } from "./authn/lanes.ts";

export default lanesDocument({
	footnote:
		"The Server's cookie middleware fills the load context; /auth routes stay on the Server.",
	heading: "Loaders read the Actor, the browser keeps it fresh",
	lanes: [
		{
			name: "Signed in",
			stops: [
				{ label: "Load context", sublabel: "actorContext" },
				{ label: "Loader or action", sublabel: "authnClientPageActorRequire" },
				{ label: "Actor", sublabel: "returned to your code" },
			],
		},
		{
			name: "No Actor",
			stops: [
				{ label: "Load context", sublabel: "actorContext is empty" },
				{ label: "Loader or action", sublabel: "authnClientPageActorRequire" },
				{ label: "Redirect", sublabel: "/auth/sign-in?returnTo=…" },
			],
		},
		{
			name: "Navigation or form submit, under a minute left",
			stops: [
				{ label: "Browser", sublabel: "authnExpiresAt from root" },
				{ label: "Refresh middleware", sublabel: "once per tab, Web Locks" },
				{ label: "/auth/refresh", sublabel: "new expiry, then navigate" },
			],
		},
	],
	title:
		"Authn client: a loader reads the Actor from the load context or redirects to sign-in with a return path, and the browser refresh middleware renews a token with under a minute left once per tab before a navigation",
});
