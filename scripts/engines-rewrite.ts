import { enginesPattern } from "./engines-pattern.ts";

export const enginesRewrite = (text: string, major: string): string =>
	text.replace(enginesPattern, `$1">=${major}"`);
