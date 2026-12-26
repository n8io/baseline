# Debugging a running app

Read when something fails, is slow or behaves wrongly, and you must find out why before changing code. Log lines: [logging.md](logging.md). Trace ids and spans: [tracing.md](tracing.md). Scripts that call the app: [scripts.md](scripts.md).

## The loop

1. **Hypothesis.** Write one sentence naming the cause you suspect and what you would see if it were true. Do not edit code yet.
2. **Instrument.** Look at what already exists before adding anything: the problem+json `traceId`, the logs with that `trace_id`, the spans of the trace. Add a span attribute ([tracing.md](tracing.md)) only when the trace cannot answer; never a `console.log` left behind.
3. **Reproduce headlessly.** Make the failure happen without a person at a browser. `pnpm build`, then:
   - `pnpm api-smoke --url <origin>` calls every route that needs no input and prints one line per call with its status and milliseconds (a read [for people only](authn.md#scopes-and-predicates) must answer 403); `--wait <seconds>` bounds the wait for the app.
   - `pnpm ui-shot --path /route [--sign-in] [--entry] [--url <origin>]` shoots pages (files go outside the repository, and are never committed or read back in full: check size, or read one downscaled copy).
   - `pnpm ui-up --check` boots the build on memory adapters and prints how long the sign-in page took.
   - A failing route you need beyond these is a new test, written first ([tests.md](tests.md)); the failing test is the reproduction.
4. **Fix** the cause, and keep the test. Confirm the hypothesis from step 1 held; when it did not, go back to step 1 with what you learned.

## Side effects in development

The Template sends no email, magic link or webhook, so there is nothing to log: sign-in is the Dev user and machine tokens from the memory issuer. A Project that adds a mailer or a webhook follows [ports.md](ports.md); its `*-open.ts` returns a stand-in in development that logs one line (`logger.info`, the template name and the recipient's id, never an address or a link token) instead of sending, so an agent sees the side effect on stdout.

## Budgets

`test/integration/api-smoke.test.ts` fails when the production build takes longer than `productionServerBootMs` to boot (the `beforeAll` timeout), or any `api-smoke` call takes 1 s or more on memory adapters. A failure is a regression: find what got slower. Do not raise a number to make it pass.

## Tracing your own agent run

Claude Code exports OpenTelemetry. Point it at the local collector instead of any hosted one, in your shell and never in a committed file:

```sh
docker compose --profile telemetry up -d otel   # Grafana on http://localhost:3001, OTLP on 4318
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```

Tool calls, token use and API requests then show in Grafana beside the app's own traces. Do not set `OTEL_LOG_USER_PROMPTS` or any header with a token. The variables are in [Claude Code's monitoring guide](https://code.claude.com/docs/en/monitoring-usage); check it for the current names.

## Production errors (read only)

Error reports are in Sentry ([tracing.md](tracing.md#tracing)). Give an agent a Sentry token with only the `event:read`, `project:read` and `org:read` scopes, through the environment (`SENTRY_AUTH_TOKEN`), never a file in the repository, and search by the `trace_id` a caller reported. A token with write scopes is never given to an agent.
