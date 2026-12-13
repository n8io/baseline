// Template script: part of the agent workflow every Project starts with.
// Which files configure what Vitest runs, for the tests-weakened check.
export const testsWeakenedConfigPattern =
	/(^|\/)vite(st)?[^/]*\.config\.[cm]?[jt]s$/;
