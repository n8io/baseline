# Logging

Read when adding, changing or removing a log line or a logger call. Spans and metrics come first: [tracing.md](tracing.md) covers them and the trace ids a log line already carries.

A log line records one event that an operator or a later investigation needs and that nothing else in the trace or metrics records.

## Log or not

Work down the list and stop at the first yes:

1. A span already times the work, or the active span can carry the fact. Add an attribute, and no log.
2. It is a count, a duration or a rate. Use a metric.
3. It is an error a Use case returns. Return the err and let the caller decide; log it only where nothing else can report it.
4. Otherwise log one line at the level that matches what the reader does next.

Never log once per item in a loop, once per poll or Schedule tick when nothing changed, on the happy path of every request (the trace already holds it), or once per retry. Log the outcome once.

## Levels

The logger's method names map to OpenTelemetry severity. The OTLP export sends each line with the SeverityText and SeverityNumber below; the stdout JSON keeps pino's own number in `level`.

<!-- ordered: severity rises down the table -->

| Method  | SeverityText | SeverityNumber | Use it for                                                                       |
| ------- | ------------ | -------------- | -------------------------------------------------------------------------------- |
| `trace` | TRACE        | 1              | Step detail for chasing one bug locally. Never on in production.                 |
| `debug` | DEBUG        | 5              | Facts useful while developing. Off in production by default.                     |
| `info`  | INFO         | 9              | A state change an operator should see once: the server is listening, a seed ran. |
| `warn`  | WARN         | 13             | Something unexpected that the code handled, such as a retry or a refused report. |
| `error` | ERROR        | 17             | An operation failed and nothing handled it. Someone may need to act.             |
| `fatal` | FATAL        | 21             | The process cannot keep running. Log it, then exit.                              |

The numbers are the first value of each OpenTelemetry range. `silent` turns all output off and is not a call. `LOG_LEVEL` defaults to `info`.

Pick the level by what the reader does next, not by how bad it feels. An err logged at `error` or `fatal` also becomes an Error report titled by the log message, so say what failed in it, and keep those for failures nothing handled.

## What to log

- Ids of the things the line is about, error codes, error class names, counts, durations, status codes and ports.
- A fixed message: a sentence that starts with a capital and holds no values. Values go in fields.

```ts
logger.info({ invoiceId }, "Invoice archived");
```

## What never to log

- **Secrets:** tokens, passwords, API keys, cookies, `authorization` headers, session ids, connection strings, DSNs and private keys. The logger redacts the known names at the top level, one level down and in headers (`@n8io/baseline-logger` builds the list). Redaction is the second line of defence. Never put a secret under any name.
- **Personal data:** names, emails, addresses, phone numbers, card numbers (none enter the app) and any Model. Log its id.
- **Inputs and bodies:** request and response bodies, query strings, Event and Port payloads, and whole objects.
- **Error text:** `err.message`, `err.detail`, `String(err)` or `JSON.stringify(err)`. They can hold input. The logger keeps the error's class, code, constraint and stack frames, and nothing else.

## How to log safely

- Get a logger from `loggerCreate()` in `@n8io/baseline-logger` and keep it in a module-level `const logger`, as `src/server.ts` does. A Package uses `loggerDefaultCreate()` and exports its own getter.
- Fields first, then a constant message. A template literal or a `+` in the message puts a value where the logger cannot redact it.
- Log a failure as `logger.error({ err }, "Invoice archive failed")`, never as `logger.error(err.message)`.
- No `console.*` in the Template or a Package. A command's own output is the one exception: scripts and tests turn the rule off.
- Never add a trace id, request id or correlation id by hand. The logger adds `trace_id` and `span_id` to every line in a trace.
- Do not look at a value to decide whether it may be logged. Leave the field out.

## Enforced by lint

- Biome `noConsole`: no `console.*` outside scripts and tests.
- [`log-message-literal.grit`](../../lint-plugins/log-message-literal.grit): a log message is a literal string or a choice between two, with no variable, no template literal and no `+`. A lone argument may also be a variable (the error), a `new` error or fields.
- [`log-secret-field.grit`](../../lint-plugins/log-secret-field.grit): a log's fields never use a secret's name (token, password, key, cookie, authorization, credential, session).
- [`log-field-semconv.grit`](../../lint-plugins/log-field-semconv.grit): a log's HTTP fields use OpenTelemetry names (`http.route`, `http.response.status_code`), not `route` or `status`.
- [`error-message-attribute.grit`](../../lint-plugins/error-message-attribute.grit): an error's message never goes on a span or into a log's fields.

Whether a line is worth writing, and which level it takes, is review judgement. A reviewer checks it against the lists above.
