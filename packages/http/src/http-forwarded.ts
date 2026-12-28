/** One element of an RFC 7239 `Forwarded` header: the parameters one proxy added, each unquoted. */
export type HttpForwardedElement = {
	by?: string;
	for?: string;
	host?: string;
	proto?: string;
};

const httpForwardedKeys = ["by", "for", "host", "proto"] as const;

const httpForwardedKeyIs = (key: string): key is keyof HttpForwardedElement =>
	httpForwardedKeys.some((known) => known === key);

// Splits on `sep` outside double quotes, so a quoted `;`, `,` or `=` stays inside its value.
const httpForwardedSplit = (text: string, sep: string): string[] => {
	const parts: string[] = [];
	let current = "";
	let quoted = false;
	let escaped = false;
	for (const char of text) {
		if (escaped) {
			current += char;
			escaped = false;
		} else if (quoted && char === "\\") {
			current += char;
			escaped = true;
		} else if (char === '"') {
			current += char;
			quoted = !quoted;
		} else if (char === sep && !quoted) {
			parts.push(current);
			current = "";
		} else {
			current += char;
		}
	}
	parts.push(current);
	return parts;
};

// True when a quote is still open at the end, so the header is malformed as a whole.
const httpForwardedQuoteOpen = (text: string): boolean => {
	let quoted = false;
	let escaped = false;
	for (const char of text) {
		if (escaped) {
			escaped = false;
		} else if (quoted && char === "\\") {
			escaped = true;
		} else if (char === '"') {
			quoted = !quoted;
		}
	}
	return quoted;
};

const httpForwardedUnquote = (value: string): string =>
	value.startsWith('"') && value.endsWith('"') && value.length >= 2
		? value.slice(1, -1).replaceAll(/\\(.)/g, "$1")
		: value;

/**
 * Parses an RFC 7239 `Forwarded` header value into one element per proxy, in the order the header
 * lists them (the nearest to the client first; each proxy appends). Keys are case-insensitive and
 * read as lower case; only `by`, `for`, `host` and `proto` are kept, and a repeated key within an
 * element keeps its first value. A malformed pair is skipped, never thrown on, and an empty element
 * is dropped. A header with an unterminated quote is malformed as a whole and gives no elements,
 * because a quote left open would swallow the separators a proxy appended after it. `for` and `by`
 * are returned as written (an IPv6 address keeps its brackets, a port stays): use
 * `httpForwardedNodeAddress` for the address alone.
 */
export const httpForwardedParse = (
	header: string | null | undefined,
): readonly HttpForwardedElement[] => {
	const text = header ?? "";
	if (httpForwardedQuoteOpen(text)) return [];
	const elements: HttpForwardedElement[] = [];
	for (const raw of httpForwardedSplit(text, ",")) {
		const element: HttpForwardedElement = {};
		for (const pair of httpForwardedSplit(raw, ";")) {
			const at = pair.indexOf("=");
			if (at < 1) continue;
			const key = pair.slice(0, at).trim().toLowerCase();
			const value = httpForwardedUnquote(pair.slice(at + 1).trim());
			if (
				!httpForwardedKeyIs(key) ||
				value === "" ||
				Object.hasOwn(element, key)
			) {
				continue;
			}
			element[key] = value;
		}
		if (Object.keys(element).length > 0) elements.push(element);
	}
	return elements;
};

/**
 * The address of an RFC 7239 node (a `for` or `by` value) without its port and brackets:
 * `"[2001:db8::1]:4711"` gives `2001:db8::1`, `192.0.2.43:47011` gives `192.0.2.43`. An obfuscated
 * identifier (`_hidden`) or `unknown` is returned as it is.
 */
export const httpForwardedNodeAddress = (node: string): string => {
	if (node.startsWith("[")) {
		const end = node.indexOf("]");
		return end === -1 ? node : node.slice(1, end);
	}
	const colon = node.indexOf(":");
	return colon === -1 || node.indexOf(":", colon + 1) !== -1
		? node
		: node.slice(0, colon);
};
