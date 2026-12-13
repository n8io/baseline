// Template script: part of the agent workflow every Project starts with.
// Why a new dependency must not be installed, or null when it may be: the package is not on npm, a pinned
// version is not on npm, or the package was first published less than minimumReleaseAge ago (a typo-squat or
// an invented name that someone registered after an agent wrote it).
import type { DependencyExistsPackument } from "./dependency-exists-registry.ts";

const exact = /^\d+\.\d+\.\d+(-[\w.]+)?$/;

export const dependencyExistsCheck = ({
	minutes,
	name,
	now,
	packument,
	skipAge,
	spec,
}: {
	minutes: number;
	name: string;
	now: number;
	packument: DependencyExistsPackument | null;
	skipAge: boolean;
	spec: string;
}): string | null => {
	if (packument === null) return `${name} is not on npm`;
	if (exact.test(spec) && packument.versions?.[spec] === undefined)
		return `${name}@${spec} is not on npm`;
	const created = packument.time?.["created"];
	if (skipAge) return null;
	if (created === undefined) return `${name} has no publish date on npm`;
	const ageMinutes = (now - Date.parse(created)) / 60_000;
	return ageMinutes < minutes
		? `${name} was first published ${created}, under the ${minutes} minute minimumReleaseAge`
		: null;
};
