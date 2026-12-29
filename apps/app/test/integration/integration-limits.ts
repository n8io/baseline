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

// Postgres takes 100 connections. Four workers were measured at 21 at once, so 12 stay well below it, and a machine
// with more CPUs than that would fail with "too many clients".
const workersMax = 12;

// How long one boot of the Server or Worker may take (production-server.ts's productionServerBootMs).
export const integrationLimitsBootMs = 20_000;

// The integration projects' limits: a hook may boot Servers, so it gets a boot's time; a test keeps
// vitest's own timeout. One worker per CPU up to workersMax, each overridable by a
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
	hookTimeout: positiveIntegerRead(
		env["INTEGRATION_HOOK_TIMEOUT_MS"],
		integrationLimitsBootMs,
	),
	maxWorkers: positiveIntegerRead(
		env["INTEGRATION_MAX_WORKERS"],
		Math.min(cpus, workersMax),
	),
	testTimeout: positiveIntegerRead(env["INTEGRATION_TEST_TIMEOUT_MS"], 5_000),
});
