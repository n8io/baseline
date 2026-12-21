import { mcpBudget } from "./mcp-budget.ts";

const nullsDrop = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(nullsDrop);
	if (typeof value !== "object" || value === null) return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([, item]) => item !== null && item !== undefined)
			.map(([key, item]) => [key, nullsDrop(item)]),
	);
};

const encoder = new TextEncoder();

// The longest prefix of `text` that fits `max` bytes, never cutting a character in half.
const prefixOf = (text: string, max: number): string => {
	const bytes = encoder.encode(text).slice(0, max);
	return new TextDecoder("utf-8", { fatal: false })
		.decode(bytes)
		.replace(/\uFFFD+$/, "");
};

/**
 * The text of a tool result as a model should read it: JSON re-written without whitespace and
 * without `null` fields (an absent field says the same), and cut to `max` bytes (default
 * `mcpBudget.resultBytes`) with a marker that names the cut and how to narrow the call: `narrow`, which
 * names only what the tool can do (default: pass a smaller limit or the cursor). Text that is not
 * JSON is only cut.
 */
export const mcpResultCompact = ({
	max,
	narrow,
	text,
}: {
	max?: number | null;
	narrow?: string | null;
	text: string;
}): string => {
	const limit = max ?? mcpBudget.resultBytes;
	const compact = (() => {
		try {
			return JSON.stringify(nullsDrop(JSON.parse(text)));
		} catch {
			return text;
		}
	})();
	const total = encoder.encode(compact).length;
	return total <= limit
		? compact
		: `${prefixOf(compact, limit)}…[truncated ${total - limit} of ${total} bytes: ${narrow ?? "pass a smaller limit or the cursor to read the rest"}]`;
};
