// The authn-server README's diagram: one request meets the middleware, which sets the Actor,
// leaves it anonymous, rejects a bad token, or sends an expiring page GET through /auth/refresh.
import { lanesDocument } from "./authn/lanes.ts";

export default lanesDocument({
	footnote:
		"The cookie middleware serves pages; the bearer middleware serves the API.",
	heading: "One request, one verdict from the middleware",
	lanes: [
		{
			name: "Valid token",
			stops: [
				{ label: "Cookie or bearer", sublabel: "sign-in cookie / header" },
				{ label: "Middleware", sublabel: "verifies the token" },
				{ label: "Actor", sublabel: "c.var.actor" },
			],
		},
		{
			name: "No token",
			stops: [
				{ label: "Request", sublabel: "no cookie, no header" },
				{ label: "Middleware", sublabel: "never rejects it" },
				{ label: "Anonymous", sublabel: "c.var.actor is undefined" },
			],
		},
		{
			name: "Invalid token",
			stops: [
				{ label: "Cookie or bearer", sublabel: "forged or malformed" },
				{ label: "Middleware", sublabel: "never anonymous" },
				{
					label: "401 or sign-in",
					sublabel: "API 401, page sign-in",
				},
			],
		},
		{
			name: "Page GET, token expires within 10 s",
			stops: [
				{ label: "Cookie", sublabel: "page GET" },
				{ label: "Middleware", sublabel: "redirects first" },
				{ label: "/auth/refresh", sublabel: "renews, back to the page" },
			],
		},
	],
	title:
		"Authn server: the middleware turns a valid cookie or bearer token into the Actor, leaves a request with no token anonymous, answers a bad token with a 401 or a sign-in, and sends a page GET about to expire through the refresh route",
});
