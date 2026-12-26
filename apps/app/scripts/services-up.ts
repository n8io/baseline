// Starts the compose services that `pnpm test:integration` needs. Locally that is all of them, Flipt
// included. In CI the integration job runs Postgres and Redis as service containers on the same ports,
// which compose would fail to bind, and starts Flipt itself, so there it starts only the services with
// the `integration` profile: the ones the Project added to compose.yaml for its tests.
import { join } from "node:path";
import { childEnvCreate } from "./child-env.ts";
import { processRun } from "./process-run.ts";
import { servicesUpArgsCreate } from "./services-up-args.ts";

const composeRun = (args: string[], inherit: boolean): string =>
	processRun({
		args: ["exec", "varlock", "run", "--", "docker", "compose", ...args],
		command: "pnpm",
		options: {
			cwd: join(import.meta.dirname, ".."),
			env: childEnvCreate({ APP_ENV: "development" }),
			inherit,
		},
	});

const args = servicesUpArgsCreate(
	process.env["CI"]
		? composeRun(
				["--profile", "integration", "config", "--format", "json"],
				false,
			)
		: null,
);
if (args !== null) composeRun(args, true);
