// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The audits the nightly run executes, each a script that prints `fail:` lines and exits 1 when something drifted.
// An audit here needs no agent and no API key. One that is fast and offline also runs per pull request as a root test.
export type Audit = { name: string; script: string; what: string };

export const auditList: readonly Audit[] = [
	{
		name: "docs-links",
		script: "scripts/docs-links-check.ts",
		what: "a relative link, #anchor or backticked repo path in a doc points at nothing",
	},
	{
		name: "docs-urls",
		script: "scripts/docs-urls-check.ts",
		what: "an external URL in a doc or README is gone",
	},
	{
		name: "packages-logging",
		script: "scripts/packages-logging-check.ts",
		what: "a Package logs at info or debug outside a boot or a stop, drops err from an error log, names a URL, or words a warn or error without its next step",
	},
	{
		name: "vendor-dts",
		script: "scripts/vendor-dts-check.ts",
		what: "a built Package type names a vendor module outside a vendor entry",
	},
	{
		name: "workflows",
		script: "scripts/audit-workflows-check.ts",
		what: "a scheduled workflow's latest run on main failed or did not run",
	},
];
