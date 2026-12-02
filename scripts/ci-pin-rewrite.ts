import { ciPinPattern } from "./ci-pin-pattern.ts";

export const ciPinRewrite = (text: string, major: number): string =>
	text.replaceAll(ciPinPattern, `$1@v${major}`);
