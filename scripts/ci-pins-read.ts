import { ciPinPattern } from "./ci-pin-pattern.ts";

export const ciPinsRead = (text: string): number[] =>
	[...text.matchAll(ciPinPattern)].map((match) => Number(match[2]));
