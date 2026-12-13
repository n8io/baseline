import { containerLogReady } from "./container-log-ready.ts";
import { dockerRun } from "./docker-run.ts";

// The shared shape of a service's vitest global setup: start the throwaway container, wait for its log to show
// `marker` `count` times, hand the host port the container published to `provide`, and return the teardown that
// removes it (also run when a step fails).
export const containerGlobalSetup = async ({
	containerPort,
	count,
	marker,
	name,
	provide,
	start,
}: {
	containerPort: number;
	count: number;
	marker: string;
	name: string;
	provide: (hostPort: string) => void;
	start: () => void;
}): Promise<() => void> => {
	start();
	const teardown = (): void => {
		dockerRun("rm", "--force", "--volumes", name);
	};
	try {
		const hostPort = dockerRun("port", name, `${containerPort}/tcp`).split(
			"\n",
		)[0];
		await containerLogReady({ count, marker, name });
		provide(hostPort ?? "");
	} catch (error) {
		teardown();
		throw error;
	}
	return teardown;
};
