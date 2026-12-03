// Starts the local compose services that `pnpm test:integration` needs. CI skips it: its integration job
// runs Postgres and Redis as service containers on the same ports, which compose would fail to bind.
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
			"up",
			"-d",
			"--wait",
		],
		command: "pnpm",
		options: {
			cwd: join(import.meta.dirname, ".."),
			env: childEnvCreate({ APP_ENV: "development" }),
			inherit: true,
		},
	});
}
