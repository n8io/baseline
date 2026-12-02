// invoice-line ↔ **Invoice line**:, the glossary term context-create and model-create look for.
export const glossaryTerm = (kebab: string): string => {
	const words = kebab.replaceAll("-", " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
};
