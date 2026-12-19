const textReplacements: Readonly<Record<string, string>> = {
	'"': "&quot;",
	"&": "&amp;",
	"'": "&#39;",
	"<": "&lt;",
	">": "&gt;",
};

/** Escapes `&`, `<`, `>`, `"` and `'`, so text is safe as HTML text or inside a quoted attribute. */
export const sharedHtmlEscape = (text: string): string =>
	text.replace(/[&<>"']/g, (char) => textReplacements[char] ?? char);

const jsonReplacements: Readonly<Record<string, string>> = {
	"&": "\\u0026",
	"<": "\\u003c",
	">": "\\u003e",
	"\u2028": "\\u2028",
	"\u2029": "\\u2029",
};

/**
 * `JSON.stringify` for a `<script>` block (`application/json`, `application/ld+json`, serialized
 * state): `<`, `>`, `&`, U+2028 and U+2029 become `\uXXXX` escapes, so a value can neither close the
 * tag nor open a comment, and the text is still the same JSON.
 * @throws {TypeError} when the value has no JSON form (`undefined`, a function or a symbol).
 */
export const sharedHtmlJsonEscape = (value: unknown): string => {
	const json: string | undefined = JSON.stringify(value);
	if (json === undefined) {
		throw new TypeError("sharedHtmlJsonEscape: value has no JSON form");
	}
	return json.replace(
		/[<>&\u2028\u2029]/g,
		(char) => jsonReplacements[char] ?? char,
	);
};
