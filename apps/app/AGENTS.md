# App

Glossaries: [CONTEXT.md](CONTEXT.md), shared, and each context's own, listed in [CONTEXT-MAP.md](CONTEXT-MAP.md). The next line loads the first; keep it alone:

@CONTEXT.md

Node 26 (`.node-version`), pnpm from `packageManager`.

## Verify

- setup: `pnpm install`
- format: `pnpm format`
- lint + format check + typecheck: `pnpm check` (30 s budget)
- unit tests: `pnpm test` (2 min budget; memory adapters only)
- integration tests: `pnpm test:integration` (4 min budget), one file: `pnpm test:integration <path>`; needs Postgres and Redis (`pnpm dev` starts them)
- most of CI: `pnpm run ci` = check, unit, integration, piece-check (HEAD only, commit first); not oasdiff, migrations, sast, image
- dev server: `pnpm dev` runs Postgres, Redis, migrate, seed, Worker. `dev:reset` wipes data, `dev:prune` removed worktrees'
- build, migrate, seed: `pnpm build`, `pnpm migrate`, `pnpm seed`
- codegen: `pnpm codegen` (after editing a `*-table.ts` file)
- new context: `pnpm context-create`; new Model: `pnpm model-create`
- API check (oasdiff): `pnpm api-check`
- pieces removable: `pnpm piece-check`
- template upgrade: `pnpm template-upgrade`; a Template or Package gap: `pnpm template-feedback --help`

Dev, tests, the Worker, migrate and seed run TypeScript directly (erasable syntax only); imports carry `.ts` and use `#imports`, not path aliases.

CI fails a command at its budget: make it faster, or set a new budget on purpose.

## Tests

- A unit test sits beside the file it covers in `src/` or `scripts/`, as `<name>.test.ts` or `<name>-<aspect>.test.ts`.
- A test that needs Postgres, Redis or Flipt names it before `.test` and runs with `pnpm test:integration`.
- A test that boots a process or spans many modules goes in `test/integration/` or `test/e2e/` (browser).
- A whole-app check sits at the app root (`architecture.test.ts`).
- A test helper sits beside its tests with `test` in its name.
- A Package's test helpers come from `@n8io/baseline-<package>/testing`, imported only by `*.test.ts(x)` and `test/` files (A24). Use them and its memory adapter, not copies of its internals.
- Test a context through its interface on memory connections (tests.md).
- Biome reads a helper named `use<Name>` as a React hook, `before` or `after` as a test hook: name helpers otherwise.

## Where new work goes

One context per business area, holding its Models (context-create.md).

| Kind of work                                      | File                             |
| ------------------------------------------------- | -------------------------------- |
| Entry: exports for outside code, and the scopes   | `index.ts`                       |
| Repository ports                                  | `domain/repositories.ts`         |
| Other ports                                       | `application/ports.ts`           |
| Errors the context returns                        | `domain/errors.ts`               |
| Model: schema and model functions                 | `domain/<model>.ts`              |
| Domain service: logic over several Models         | `domain/<name>.ts`               |
| One Use case per file, tested on memory adapters  | `application/<model>-<verb>.ts`  |
| Use cases factory and its type                    | `application/*-use-cases.ts`     |
| A helper two Use cases share                      | `application/<model>-<thing>.ts` |
| Routes, streams, Event handlers, Schedules, Seeds | `adapters/inbound/`              |
| Port implementations, tables, contract tests      | `adapters/outbound/`             |
| Each error's HTTP status, for routes and pages    | `<model>-error-status.ts`        |
| A test through the context's interface            | `<file>.test.ts`                 |
| A helper only the context's tests share           | `testing/<model>-<thing>.ts`     |

- Outside code imports only `index.ts`, the context's one interface (A5).
- `domain/` and `application/` never import `adapters/`; `index.ts` wires them.
- Only a Model's model functions make or change it (A29); adapters hold no business logic.
- Name things generic to specific: prefix, subject, then action or qualifier (`invoiceCreate`, `postgresPoolCreate`, `invoiceRepositoryPostgresCreate`). A23 checks it:
  - An exported name never starts with a verb.
  - Every exported function in a Package starts with its Package's name, or in a context with its context's or Model's name (`queueConsumerCreate`, `invoiceIsStale`).
  - A function that builds and returns a thing ends in `Create`. `Repository`, `Schema`, `Routes` and adapter names (`Memory`, `Postgres`, `Redis`) come last before it: `invoiceRepositoryPostgresCreate`, `idSchemaCreate`.
  - A predicate (a `boolean` or type-predicate return) names its model first, then `Is`, `Has` or `Can`: `invoiceIsPaid`, `invoiceHasLines`, `invoiceCanRefund`. A method or option callback keeps the `isAlive()` form.
  - A file is named after its primary export without `Create` (`invoice-routes.ts` has `invoiceRoutesCreate`) or the one subject all its exports share (`cursor.ts`). Port adapters are `<port>.memory.ts` and `<port>.postgres.ts` (A19 needs it), shared cases `<port>.contract.ts`.
  - Exceptions:
    - A Use case file exports the Use case by its business verb, not as a factory: `invoice-create.ts` exports `invoiceCreate(ports)`. So a new Model comes from `invoiceNew`.
    - A conversion keeps `From` or `To` and no `Create`: `idFromUuid`, `actorFromClaims`.
    - `ok` and `err` (result Package) take no prefix.
    - Types and schemas are not functions: a schema that is its type is PascalCase (`Invoice`), any other camelCase (`invoiceCreated`, `invoiceCached`).
    - React hooks (`use…`), components, React Router's own export names (`loader`, `action`, `links`) and names a library spells are framework names.
- Up to two positional inputs (the second strongly coupled, maybe optional); three or more take one typed object (`queueScheduleCreate({ cron, name, run })`), whose optional fields are `?: T | null`. A callback whose shape a library fixes takes a `biome-ignore` naming the library. Test helpers are exempt.
- A read across contexts goes through an ACL in `adapters/outbound/`. A reaction is an Event.
- UI pages live in `src/ui/`. They import contexts only through `index.ts`.
- `domain/` imports only itself, `src/domain/`, Zod, `src/{id-schema,sort-list}.ts`, the result Package, authn and id types (A2).
- A Use case reads the clock port, never `new Date()` or `Date.now()` (A26).
- Inside a transaction a Use case calls only the clock on its ports; every other port waits until it returns (A37).
- Use cases return `err()`; they and `domain/` never throw or catch (A27), but for a bug under `// unreachable:` (data.md).
- A function never edits an input: return a new value, or explain under `// mutates: <why>` (A30).
- A table column built with another context's id prefix (`postgresIdColumnCreate("order")`) needs that context's `deleted` Event handler (A14). `adapters/inbound/` never calls `.openapi(` on a schema it imports; build its own (A25).

### Stop and ask

Stop and ask the user when:

- the work fits no single context;
- a glossary term is new or changes meaning, or a new business verb or Event is needed;
- a new context is needed (propose a name and a one-line definition);
- a new dependency is needed, including any UI dependency beyond Tailwind, shadcn/ui, `cn()` and lucide;
- a hard rule, its check or a budget would change;
- a second pattern would be added for something that has one;
- a transaction needs a timeout longer than 5 s;
- a migration needs a `destructive.md`;
- the `oasdiff` check would be skipped;
- the app would accept card data;
- the app would start a child process at runtime;
- an OpenTelemetry instrumentation would be added;
- a secret cannot come from `.env.schema` and Infisical.

For several contexts at once, one approved plan answers the questions it covers (planning.md).

Other hard rules: no `any`; every Biome and Semgrep suppression states a reason (`// nosemgrep: <rule-id> -- <reason>`; `.semgrepignore` holds generated paths only); no `@ts-expect-error` or `@ts-ignore` in `src/contexts/**`; every test asserts with `expect()`; no `vi.mock`, `vi.fn`, `vi.spyOn` or fake timers; Vitest is the only runner; no URL from joined strings: `new URL()` (`url-native`).

## Glossary rules

- Names in code, tests, UI copy, tickets, PRs and commits come from the glossaries. No `_Avoid_` alias, nor an upstream context's term outside adapters.
- Never edit the shared `CONTEXT.md`; propose changes to baseline.
- Ask before adding or changing a term or a context, giving the term, its definition and `_Avoid_` list. Never add one the user did not answer.
- The entry lands in the same PR, listed in its "Glossary" section.
- A context's `CONTEXT-MAP.md` row comes before `pnpm context-create` and goes with the context.
- Code using another word for a term gets a rename ticket per term, never a rename in passing. Renames go everywhere, expand then contract.
- Run `pnpm glossary-check` before a PR; each hit fails CI.

## Rules no tool checks

- An action calls exactly one write Use case. A loader may call any number of read Use cases across contexts. A Use case writes once if it can.
- Track an analytics event after commit, named like the Event for the same change (`invoice.created`). The Model's analytics port lists every name it sends.
- A scheduled Use case handles everything due as of now, not a fixed batch: one run covers any number of missed ticks, and a repeat changes nothing.
- Make cut-off work safe to redo (delivery is at least once).
- Reuse a shadcn component; add one only with `pnpm exec shadcn add <name>`.
- Before every push, run /simplify, then /code-review, then /security-review last, on the committed code. The push hook checks all three: /security-review must match HEAD, and the other two stay valid for up to 50 changed lines.

## Env and secrets

- Declare every variable in `.env.schema`. Secrets are `@sensitive` by default.
- In `.env.production` a secret is an `infisical()` reference. Never put a value in a committed file.
- Read `ENV` from `#env`. Never read `process.env`.
- Put dev and test values in `.env.development` and `.env.test`.
- `memory://` URLs are allowed only in development and test.

## Privacy

- Logs, spans, metrics, analytics events and Error reports carry only ids, error codes, class names, counts and timings. Never a Model, an input or error message text.
- Paths and queries carry no personal data. Path params are ids.
- Card numbers never enter the app.

## Read when

- A role, a scope, a dev user or a machine-only Use case: [authn.md](docs/agents/authn.md); a secret link or short id: [secret-links.md](docs/agents/secret-links.md); a password to keep: [sealed-values.md](docs/agents/sealed-values.md)
- A new context, Model, Seed, model function or Use case; one Model per transaction: [context-create.md](docs/agents/context-create.md)
- An Event handler or a Domain event: [events.md](docs/agents/events.md)
- A context reading another (an ACL), or a saga across contexts: [acl.md](docs/agents/acl.md)
- A table, a repository, a list, a migration, SQL or a cached read: [data.md](docs/agents/data.md); a Model's list: [child-list.md](docs/agents/child-list.md)
- A Schedule: [schedules.md](docs/agents/schedules.md)
- A page: [ui.md](docs/agents/ui.md); offline: [offline.md](docs/agents/offline.md)
- A log line: [logging.md](docs/agents/logging.md); a span, attribute or metric: [tracing.md](docs/agents/tracing.md); a failure or slowness: [debugging.md](docs/agents/debugging.md)
- Deploying a Project: [deploy.md](docs/agents/deploy.md)
- Kubernetes or several instances: [deploy-kubernetes.md](docs/agents/deploy-kubernetes.md)
- `/template-upgrade`: [template-upgrade.md](docs/agents/template-upgrade.md)
- A route, its method, a field or an error under `/api/v1`: [api.md](docs/agents/api.md)
- A dependency or Dependabot PR: [dependency-updates.md](docs/agents/dependency-updates.md)
- Closing what you open (`await using`): [using.md](docs/agents/using.md)
- A context's tests: [tests.md](docs/agents/tests.md)
- An outside service (email): [ports.md](docs/agents/ports.md); uploads: [file-storage.md](docs/agents/file-storage.md); phone alerts: [phone-notifications.md](docs/agents/phone-notifications.md)
- A vendor-only setting (Postgres TLS), or a vendor name (only `src/*-open.ts`, A36): [vendor-settings.md](docs/agents/vendor-settings.md)
- A script that calls the running app: [scripts.md](docs/agents/scripts.md)
- Removing, restoring or keeping (`piecesKept`) a piece: [pieces.md](docs/agents/pieces.md)
- The SDK and CLI: [clients.md](docs/agents/clients.md)
- Planning several contexts: [planning.md](docs/agents/planning.md)
- A feature flag or kind (Flipt MCP: `@flipt-io/mcp-server-flipt-v2`): [feature-flags.md](docs/agents/feature-flags.md)
- A fresh cloud machine: [agent-setup.md](docs/agents/agent-setup.md)
- A hook or deny rule blocked you: [agent-hooks.md](docs/agents/agent-hooks.md); sandbox, secrets, MCP: [security.md](docs/agents/security.md)
