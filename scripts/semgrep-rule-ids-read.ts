// The registry answers in YAML or JSON (p/nodejs and p/secrets come as JSON). Each rule id is its file path with dots, then the
// rule's own id: `javascript.jose.security.jwt-hardcode.jwt-hardcode`.
export const semgrepRuleIdsRead = (text: string): string[] => {
	if (!text.trimStart().startsWith("{"))
		return [...text.matchAll(/^- id: (\S+)$/gm)].map((match) =>
			String(match[1]),
		);
	const registry: { rules: { id: string }[] } = JSON.parse(text);
	return registry.rules.map((rule) => rule.id);
};
