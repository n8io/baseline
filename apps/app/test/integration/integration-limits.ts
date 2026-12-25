export type IntegrationLimits = {
	hookTimeout: number;
	maxWorkers: number;
	testTimeout: number;
};

const positiveIntegerRead = (
	value: string | undefined,
	fallback: number,
): number => {
	const parsed = Number(value);
	return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

// The integration projects' limits: vitest's own timeouts and one worker per CPU, each overridable by a
// variable that reaches every integration run (a flag reaches only the last vitest run of
// `pnpm test:integration`, and the project config would override it anyway). A busy or small machine
// sets INTEGRATION_MAX_WORKERS lower and the two timeouts higher.
export const integrationLimitsRead = ({
	cpus,
	env,
}: {
	cpus: number;
	env: Record<string, string | undefined>;
}): IntegrationLimits => ({
	hookTimeout: positiveIntegerRead(env["INTEGRATION_HOOK_TIMEOUT_MS"], 10_000),
	maxWorkers: positiveIntegerRead(env["INTEGRATION_MAX_WORKERS"], cpus),
	testTimeout: positiveIntegerRead(env["INTEGRATION_TEST_TIMEOUT_MS"], 5_000),
});
