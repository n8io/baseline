/**
 * The first sentence of `text`, cut to `max` characters with an ellipsis when it is longer, so a
 * description a client reads on every `tools/list` stays short. Text with no sentence end is cut
 * the same way.
 */
export const mcpTextShorten = ({
	max,
	text,
}: {
	max: number;
	text: string;
}): string => {
	const first = text.trim().split(/(?<=[.!?])\s/)[0] ?? "";
	return first.length <= max ? first : `${first.slice(0, max - 1).trimEnd()}…`;
};
