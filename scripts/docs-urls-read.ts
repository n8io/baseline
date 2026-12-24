// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Reads the external https URLs a Markdown document links to or prints, outside code fences, each once.
const urlPattern = /https:\/\/[^\s)<>"'`\]|]+/g;

// Service endpoints the docs name as allowed origins; they answer no page.
const endpointHosts = new Set([
	"clientsdk.launchdarkly.com",
	"clientstream.launchdarkly.com",
	"events.launchdarkly.com",
	"stream.launchdarkly.com",
	"sdk.launchdarkly.com",
]);

// A URL that stands for a family of pages, a service endpoint or a page behind a sign-in is no page to fetch.
const isTemplate = (url: URL): boolean =>
	/[<>{}$*]|%7B|%3C/i.test(url.href) ||
	endpointHosts.has(url.hostname) ||
	url.pathname.endsWith("/auth_callback") ||
	url.hostname.endsWith(".example") ||
	/-$/.test(url.pathname) ||
	(url.hostname === "raw.githubusercontent.com" &&
		url.pathname.endsWith("/")) ||
	(url.hostname === "github.com" && /\/settings(\/|$)/.test(url.pathname)) ||
	/(^|\.)(example\.(com|org)|localhost)$/.test(url.hostname) ||
	url.hostname.endsWith(".invalid") ||
	url.hostname.endsWith(".test");

const urlParse = (text: string): URL | undefined => {
	try {
		return new URL(text.replace(/[.,;:!?]+$/, ""));
	} catch {
		return undefined;
	}
};

export const docsUrlsRead = (markdown: string): string[] => {
	let inFence = false;
	const urls = new Set<string>();
	for (const line of markdown.split("\n")) {
		if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
		if (inFence) continue;
		for (const [match = ""] of line.matchAll(urlPattern)) {
			const url = urlParse(match);
			if (url !== undefined && !isTemplate(url)) urls.add(url.href);
		}
	}
	return [...urls];
};
