# Getting started

From nothing to a running Project with its first bounded context and a call to its API, in about ten minutes. Every command below was run, in order, on a fresh render.

You need the Node version in `.node-version` ([fnm](https://github.com/Schniz/fnm) reads it), pnpm 12, Docker, and for the GitHub half a signed-in [GitHub CLI](https://cli.github.com).

## 1. Make the Project

```sh
git clone https://github.com/n8io/baseline && cd baseline
fnm use && pnpm install
pnpm app-create --name invoices --description "Billing for our customers"
```

You get `./invoices`: the newest Template release, committed, with a private GitHub repo whose main takes squash-merged pull requests only and needs the `ci / gate` check. Add `--no-github` to skip the repo (`--github-only` does that half later); `--without ui,cache` leaves pieces out from the first commit. More: [project-create.md](agents/project-create.md).

## 2. Run it

```sh
cd invoices
pnpm dev
```

`pnpm dev` starts Postgres 18 and Redis 8 in Docker, migrates, seeds, then runs the Worker beside the dev server. Open the URL it prints. Sign-in is a memory issuer, so you need no identity provider and no secrets. Stop with Ctrl-C; `pnpm dev:reset` wipes the local data.

## 3. Add a bounded context

A new Project has none. Agree its name and a Model's term first, in the glossary the code is checked against.

```sh
# 1. a row in CONTEXT-MAP.md under "## Contexts":  | `invoice` | `src/contexts/invoice/CONTEXT.md` |
pnpm format                     # the map's table must be aligned
pnpm context-create invoice     # the shell; its lint errors clear in the next step
# 2. in src/contexts/invoice/CONTEXT.md, under "## Language":  **Invoice**: An amount owed by a customer.
pnpm model-create invoice invoice --bare --seed
pnpm codegen --name invoice_create
```

`model-create` writes the Model (`id`, a unique `name`, `createdBy`, timestamps), its table, Use cases, HTTP routes, tests and an Event, wires them in, then runs `pnpm check` and `pnpm test`. `--bare` is the core; `--seed` adds development rows. `codegen` writes the migration from the table. Shape the Model in `src/contexts/invoice/domain/invoice.ts` and its table in `adapters/outbound/invoice-table.ts`, then run `pnpm codegen --name <what_changed>` again. More: [context-create.md](../apps/app/docs/agents/context-create.md).

## 4. Call it

With `pnpm dev` running, ask the memory issuer for a token (the dev client `dev-client`), then use the API:

```sh
U=http://localhost:<port>   # the port `pnpm dev` printed
T=$(curl -s $U/auth/token -H "origin: $U" -d grant_type=client_credentials -d client_id=dev-client | jq -r .access_token)

curl -s -XPOST $U/api/v1/invoices -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"name":"INV-1"}'
# {"id":"invoice_01m9…","name":"INV-1","createdBy":"dev-client",…}
curl -s -XPOST $U/api/v1/invoices -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"name":"INV-1"}'
# {"status":409,"title":"Conflict","code":"InvoiceNameTaken"}
curl -s -X QUERY $U/api/v1/invoices -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"limit":10}'
```

A read with input is `QUERY` with a JSON body ([api.md](../apps/app/docs/agents/api.md)). `/api/v1/docs` is the same API as an interactive reference, and `pnpm api-smoke` calls every read that needs no input.

## 5. Use the Packages

The Project already depends on every Package and wires each once, so you use them from your contexts. Open `src/contexts/invoice/application/invoice-create.ts`: it uses four.

| Package    | In that file                                                             | What it gave you                                                      |
| ---------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `id`       | `idCreate("invoice")`                                                    | `invoice_01m9…`: another Model's id fails to parse as this one        |
| `result`   | returns `Result<Invoice, InvoiceNameTakenError>`                         | The duplicate name above is a value that becomes a 409, never a throw |
| `postgres` | `ports.invoiceTransaction(…)`                                            | The insert and the Event commit together or not at all                |
| `queue`    | `transaction.invoiceEvents.publish({ name: "invoice.created", key: … })` | The Worker delivers it to each Event handler, in order per Event key  |

The rest you turn on per Model, or read from the one wiring file:

| I want…                               | Do                                                                                                                                 | Package                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| a cached read, pages that update live | `pnpm model-create invoice receipt --bare --cache --live`                                                                          | [`cache`](../packages/cache), [`live`](../packages/live) |
| to track what an Actor did            | `--analytics` on `model-create`                                                                                                    | [`analytics`](../packages/analytics)                     |
| to react to another context's Event   | A handler in `adapters/inbound/`, listed in the context's `index.ts` ([events.md](../apps/app/docs/agents/events.md))              | [`queue`](../packages/queue)                             |
| a log line                            | `const logger = loggerCreate(); logger.info({ invoiceId }, "Invoice archived")` ([logging.md](../apps/app/docs/agents/logging.md)) | [`logger`](../packages/logger)                           |
| a feature flag                        | Declare it in `src/flags.ts`, read it with `flags.get("name")` ([feature-flags.md](../apps/app/docs/agents/feature-flags.md))      | [`feature-flags`](../packages/feature-flags)             |
| a Schedule                            | `--schedule` on `model-create` ([schedules.md](../apps/app/docs/agents/schedules.md))                                              | [`queue`](../packages/queue)                             |
| to know who is calling                | The `Actor` every Use case takes first ([authn.md](../apps/app/docs/agents/authn.md))                                              | [`authn`](../packages/authn)                             |

Telemetry, health probes, shutdown, the error tracker and the SDK are wired for you and need nothing from a context. Each Package's README lists its exports and a tested example; the full list is in the [root README](../README.md#packages).

## 6. Keep going

| Task                             | Command                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| Lint, format check and typecheck | `pnpm check`                                                                         |
| Unit tests, on memory adapters   | `pnpm test`                                                                          |
| Most of CI before you push       | `pnpm run ci`                                                                        |
| Take out a piece you don't use   | `pnpm piece-remove <piece>` ([pieces.md](../apps/app/docs/agents/pieces.md))         |
| Pull the newest Template release | `pnpm template-upgrade` ([walkthrough](../apps/app/docs/agents/template-upgrade.md)) |

Commit your first context on a branch and open a pull request: main merges it by squash once `ci / gate` passes. Your agent starts at the Project's [`AGENTS.md`](../apps/app/AGENTS.md).
