// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// What the built-types scan reports: a vendor module that is new, and an allowance that no longer applies.
import { vendorDtsAllowed } from "./vendor-dts-allowed.ts";

export const vendorDtsProblems = (found: string[]): string[] => {
	const unique = [...new Set(found)];
	return [
		...unique
			.filter((key) => !(key in vendorDtsAllowed))
			.map((key) => `${key} is named in a built type outside a vendor entry`),
		...Object.keys(vendorDtsAllowed)
			.filter((key) => !unique.includes(key))
			.map((key) => `${key} is allowed but no longer named; remove it`),
	];
};
