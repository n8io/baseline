import { nodeProsePattern } from "./node-prose-pattern.ts";

export const nodeProseRewrite = (text: string, major: string): string =>
	text.replace(nodeProsePattern, `Node ${major}`);
