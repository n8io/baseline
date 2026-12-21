// What template-upgrade prints about the tests it weakens: the section to paste into the pull request.
import type { TemplateUpgradeWeakened } from "./template-upgrade-weakened.ts";

// What the upgrade prints: the `## Removed tests` section to paste into the pull request body, which
// tests-weakened reads, naming each file with the reason.
export const templateUpgradeWeakenedMessage = ({
	release,
	weakened,
}: {
	release: string;
	weakened: TemplateUpgradeWeakened[];
}): string =>
	[
		"template-upgrade: these Template tests lost expect( calls or went. tests-weakened fails the upgrade's pull request until its body names each file under `## Removed tests`, so paste this:",
		"",
		"## Removed tests",
		"",
		...weakened.map(({ from, path, to }) =>
			to === undefined
				? `- ${path}: Template release ${release} deleted it`
				: `- ${path}: Template release ${release} changed its expect( calls from ${from} to ${to}`,
		),
		"",
	].join("\n");
