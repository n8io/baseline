// What every fixture awaits once its imports are loaded: prints "ready", then waits for one line
// on stdin. register.test.ts starts a fixture in a beforeAll and waits for "ready", so the cold
// start (Node, the preload and the SDK: seconds on a busy CI runner) is setup, and the test times
// only what the fixture does after the "go" line.
import { createInterface } from "node:readline";

export const telemetryFixtureGoWait = async (): Promise<void> => {
	const lines = createInterface({ input: process.stdin });
	console.log("ready");
	await lines[Symbol.asyncIterator]().next();
	lines.close();
};
