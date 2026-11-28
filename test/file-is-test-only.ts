// Tests, contract tests, Vitest global setups and `<package>-test-*` helpers.
export const fileIsTestOnly = (p: string): boolean =>
	/\.test\.tsx?$|\.contract\.ts$|-global-setup\.ts$|(^|\/)[^/]*-test-[^/]*(\/|$)/.test(
		p,
	);
