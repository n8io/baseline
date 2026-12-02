import { execFileSync } from "node:child_process";
import { redisContainerRun } from "./redis-container-run.ts";
import { redisImage } from "./redis-image.ts";

// The container the lifetime test ends. Started here, before any test, so its start and pull are not
// inside the test's budget; the test only kills it and waits for Docker's removal event.
export const redisRootSetupLifetimeName = "baseline-redis-lifetime-test";

// Pulls the pinned image, starts the lifetime container, and removes it when the run ends.
export default function redisRootSetup(): () => void {
	execFileSync("docker", ["pull", "--quiet", redisImage], { stdio: "pipe" });
	execFileSync("docker", ["rm", "--force", redisRootSetupLifetimeName], {
		stdio: "pipe",
	});
	redisContainerRun(redisRootSetupLifetimeName, 1200);
	return (): void => {
		execFileSync("docker", ["rm", "--force", redisRootSetupLifetimeName], {
			stdio: "pipe",
		});
	};
}
