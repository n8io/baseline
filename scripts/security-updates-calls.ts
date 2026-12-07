// Turns on Dependabot alerts, then Dependabot security updates, which need the alerts on.
export const securityUpdatesCalls = (repository: string) =>
	["vulnerability-alerts", "automated-security-fixes"].map((setting) => [
		"api",
		"--method",
		"PUT",
		`repos/${repository}/${setting}`,
	]);
