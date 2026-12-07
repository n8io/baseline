// The registry answers in YAML or JSON (p/nodejs and p/secrets come as JSON). Each rule id is its file path with dots, then the
// rule's own id: `javascript.jose.security.jwt-hardcode.jwt-hardcode`.
export const semgrepRuleIdsRead = (text: string): string[] =>
	text.trimStart().startsWith("{")
		? (JSON.parse(text) as { rules: { id: string }[] }).rules.map(
				(rule) => rule.id,
			)
		: [...text.matchAll(/^- id: (\S+)$/gm)].map((match) => String(match[1]));
