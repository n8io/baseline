import type { AuthnMemoryUser } from "@n8io/baseline-authn";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";

const authnHtmlEscape = (text: string): string =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll('"', "&quot;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");

// No inline styles: the Project's CSP blocks them.
const page = (title: string, body: string): string =>
	`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body>${body}</body></html>`;

const userButton = ({
	returnTo,
	user,
}: {
	returnTo: string;
	user: AuthnMemoryUser;
}): string => {
	const scopes = user.scopes.length === 0 ? "no scopes" : user.scopes.join(" ");
	return `<form method="post" action="/auth/sign-in"><input type="hidden" name="who" value="${authnHtmlEscape(user.id)}"><input type="hidden" name="returnTo" value="${authnHtmlEscape(returnTo)}"><button type="submit">${authnHtmlEscape(user.name)}</button> <small>${authnHtmlEscape(scopes)}</small></form>`;
};

/** The memory issuer's sign-in page: one button per `memoryUsers` entry. */
export const authnServerSignInPageMemoryForm = ({
	returnTo,
	users,
}: {
	returnTo: string;
	users: readonly AuthnMemoryUser[];
}): string =>
	page(
		"Sign in (local)",
		`<h1>Sign in</h1><p>Local issuer: no password, development and test only.</p>${users.map((user) => userButton({ returnTo, user })).join("")}`,
	);

/** Shown when the provider refuses or the sign-in flow cannot be checked; never echoes the reason. */
export const authnServerSignInPageFailed = (returnTo: string): string =>
	page(
		"Sign-in failed",
		`<h1>Sign-in failed</h1><p><a href="${authnHtmlEscape(sharedUrlPathCreate({ path: "/auth/sign-in", query: { returnTo } }))}">Try again</a></p>`,
	);
