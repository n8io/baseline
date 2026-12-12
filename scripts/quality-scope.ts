// The ratchet's unit of account: one Package (packages/queue), the Template (apps/app) or one top-level
// directory (scripts, test, site), so a count that rises names the place to look.
export const qualityScope = (path: string): string => {
	const [first = "", second = ""] = path.split("/");
	return first === "packages" || first === "apps"
		? `${first}/${second}`
		: first;
};
