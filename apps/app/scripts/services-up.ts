// Starts the local compose services that `pnpm test:integration` needs, Flipt included. CI skips it: its
// integration job runs Postgres and Redis as service containers on the same ports, which compose would
// fail to bind, and starts Flipt itself.
import { join } from "node:path";
import { childEnvCreate } from "./child-env.ts";
import { processRun } from "./process-run.ts";

if (!process.env["CI"]) {
	processRun({
		args: [
			"exec",
			"varlock",
			"run",
			"--",
			"docker",
			"compose",
			// Flipt is off by default (compose.yaml's `flipt` profile); the integration tests that need it
			// run here. A Project without the feature-flags piece has no such profile, which compose ignores.
			"--profile",
			"flipt",
			"up",
			"-d",
			"--wait",
			"--wait-timeout",
			"120",
		],
		command: "pnpm",
		options: {
			cwd: join(import.meta.dirname, ".."),
			env: childEnvCreate({ APP_ENV: "development" }),
			inherit: true,
		},
	});
}
