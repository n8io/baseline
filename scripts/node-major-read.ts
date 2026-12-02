import { readFileSync } from "node:fs";
import { join } from "node:path";

export const nodeMajorRead = (root: string): string => {
	const major = readFileSync(join(root, ".node-version"), "utf8")
		.trim()
		.replace(/^v/, "")
		.split(".")[0];
	if (!major || !/^\d+$/.test(major)) {
		throw new Error(".node-version must start with a Node major, such as 26");
	}
	return major;
};
