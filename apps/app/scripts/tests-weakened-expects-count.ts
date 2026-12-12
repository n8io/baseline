// Template script: part of the agent workflow every Project starts with.
// How many `expect(` calls a test file makes, `expect.soft(` and `expect.poll(` included.
export const testsWeakenedExpectsCount = (source: string): number =>
	source.match(/\bexpect(?:\.[a-zA-Z]+)?\(/g)?.length ?? 0;
