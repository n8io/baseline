const wait = ["up", "-d", "--wait", "--wait-timeout", "120"];

/**
 * The `docker compose` arguments that start the integration tests' services, or null when there is nothing to start.
 * `ciConfig` is `docker compose --profile integration config --format json` in CI, and null on a developer's machine.
 */
export const servicesUpArgsCreate = (
	ciConfig: string | null,
): string[] | null => {
	// Compose ignores a profile no service has: a Project without the feature-flags piece has no `flipt`.
	if (ciConfig === null) {
		return ["--profile", "flipt", "--profile", "integration", ...wait];
	}
	const { services = {} } = JSON.parse(ciConfig) as {
		services?: Record<string, { profiles?: string[] }>;
	};
	const names = Object.entries(services)
		.filter(([, service]) => service.profiles?.includes("integration"))
		.map(([name]) => name);
	return names.length === 0
		? null
		: ["--profile", "integration", ...wait, "--no-deps", ...names];
};
