import { readFileSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";

export const nodeMajorRead = (root: string): string => {
	const text = readFileSync(join(root, ".node-version"), "utf8").trim();
	// coerce takes `26`, `v26.1` and `26.1.0-rc.1` alike, but would also pick the digits out of `lts/26`.
	const version = /^v?\d/.test(text) ? semver.coerce(text) : null;
	if (version === null) {
		throw new Error(".node-version must start with a Node major, such as 26");
	}
	return String(version.major);
};
