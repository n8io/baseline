// Template script helper: cuts a failed check or test run's output to the lines that name the failure
// (failing tests, errors, the tasks that failed), capped so the agent is not flooded.
const maxLines = 60;
const failure = /(FAIL|✗|×|AssertionError|error TS|^Failed:| ERROR )/;

export const agentHookSummaryWrite = (output: string): string => {
	const lines = output.split("\n").filter((line) => failure.test(line));
	const kept = (lines.length > 0 ? lines : output.split("\n")).slice(
		0,
		maxLines,
	);
	return `The check or the unit tests failed. Fix them before you stop:\n${kept.join("\n")}`;
};
