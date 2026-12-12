// The ratchet's unit of account: one Package (packages/queue), the Template (apps/app) or one top-level
// directory (scripts, test, site), so a count that rises names the place to look. Everything else (root
// files, docs, .github) is `other`, so no warning escapes the count.
export const qualityScope = (path: string): string => {
	const [first = "", second = ""] = path.split("/");
	if (first === "packages" || first === "apps") return `${first}/${second}`;
	return ["scripts", "site", "test"].includes(first) ? first : "other";
};
