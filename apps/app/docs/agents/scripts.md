# Scripts that call the API

Read when a task adds a script to `scripts/` that talks to a running app: a smoke check, a feed, an import, a load run. `scripts/api-smoke.ts` (`pnpm api-smoke`) is the pattern; copy it and change what it calls.

## What a script does, in order

1. Parses its flags with `argsParse` from `scripts/args.ts` (strict `parseArgs` from `node:util`), so an unknown flag prints the usage and exits 1, and `--help` prints the usage and exits 0. A default lives in the option, not in the code below it. A command it shells out to runs through `processRun` or `gitRun` from `scripts/process-run.ts`; only a call whose exit status is the answer (a version probe, `check.ts`'s steps, `pnpmRun`, clients-release's `npm`, a cleanup that may find nothing) uses `spawnSync`, with a comment saying so.
2. Waits for the app with a deadline. The app may still be booting, so poll a cheap route (`/api/v1/openapi.json`) with `retryUntil` (`scripts/retry-until.ts`: a deadline, and waits that double with jitter) until it answers or `--wait` seconds pass, then fail with what it waited for. Never loop without a deadline, and never `sleep` a guessed number of seconds.
3. Gets a token. In development and test the memory issuer hands one to a machine client; the script never signs a token itself and never imports `@n8io/baseline-authn/testing`:

```ts
const { authorization } = await authnMemoryTokenFetch({
	baseUrl: url,
	clientId: "dev-client",
});
```

A memory token lives 15 minutes. A script that can run longer (a feed, an import, a load run) creates `const authorization = authnMemoryAuthorizationCreate({ baseUrl: url, clientId: "dev-client" })` instead and sends `await authorization()` with every call: it fetches a new token before the held one expires. After a 401, retry once with `await authorization({ renew: true })`. The client and its scopes are in `src/authn.ts` ([authn.md](authn.md)). Against a real provider there is no such route: pass a token in through a variable instead, never as a flag, which shell history keeps.
4. Does its work and prints one line per call with its outcome, then a summary line with the counts.
5. Sets `process.exitCode` (0 when every call succeeded, 1 when any failed) and returns. It never calls `process.exit`, because that skips the next step.
6. Flushes telemetry last, in a `finally`, with `await telemetryShutdown()`. The script runs through `src/preload.ts` like every entry, so its calls are spans in the same trace as the Server's; unflushed spans are lost when the process ends.

## Scripts that start services

A script or command that starts services (`pnpm dev`, `pnpm test:integration`, `scripts/services-up.ts`, `pnpm ui-up`) fails fast and can run twice:

- It has a deadline. `docker compose up` carries `--wait --wait-timeout 120`, a poll loop has `--wait <seconds>`, and a step that exceeds its deadline exits 1 and says what it waited for. Never a loop without a deadline.
- It is idempotent. A second run finds the running service and reuses it (compose `up -d` does), or picks a free port like `ui-up`; it never fails because the first run already did the work.

## The package.json line

```json
"api-smoke": "node --import ./scripts/node-version-require.ts --import ./src/preload.ts scripts/api-smoke.ts"
```

- `./scripts/node-version-require.ts` comes first, so an older Node stops with "This script needs Node 26" before the next import fails on syntax it cannot read.
- `./src/preload.ts` loads the environment (varlock) and the telemetry SDK. A script that needs neither (a pure file tool such as `glossary-check`) keeps only the first import: `node --import ./scripts/node-version-require.ts scripts/<name>.ts`.

## Rules

- A script runs `main` only under `if (import.meta.main)`, so importing it runs nothing. The part worth testing is a pure function it exports (`apiSmokeRoutesFind`), tested in `scripts/<name>.test.ts`. Another script may import such a function, but a helper several scripts share goes in a module of its own that is not a command, so using it does not load a whole command.
- A script that needs a served app is tested in `test/integration/`, which boots the production build on memory adapters (`productionServerStart`) and runs the script as a child process. Set the three `OTEL_*_EXPORTER` variables to `none` for the child: with an OTLP endpoint and no collector, the last export holds the exit for seconds.
- Exports follow the naming rules like everything else: subject first, `apiSmokeRoutesFind`, not `findRoutes`.
- Seed data is not a script: `pnpm seed` runs `src/seed.ts`, and each context lists its own `<model>Seed` ([context-create.md](context-create.md#seeds)).
