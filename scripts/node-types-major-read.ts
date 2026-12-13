import { nodeTypesPattern } from "./node-types-pattern.ts";

export const nodeTypesMajorRead = (text: string): string | undefined =>
	nodeTypesPattern.exec(text)?.[2];
