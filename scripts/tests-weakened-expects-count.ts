// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// How many `expect(` calls a test file makes, `expect.soft(` and `expect.poll(` included.
export const testsWeakenedExpectsCount = (source: string): number =>
	source.match(/\bexpect(?:\.[a-zA-Z]+)?\(/g)?.length ?? 0;
