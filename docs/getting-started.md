# Getting started

From nothing to a running Project with its first bounded context and a call to its API, with Docker running. Every command below was run, in order, on a fresh render.

You need Node 26 (`.node-version`; [fnm](https://github.com/Schniz/fnm) reads it), pnpm 12, Docker, and for the GitHub half a signed-in [GitHub CLI](https://cli.github.com).

## Or let your agent drive

<details><summary><b>Setup prompt for your agent</b></summary>

Paste this into a fresh agent session in an empty folder. It asks what you want to build, agrees a glossary of terms, proposes a stack you approve or change, writes a plan you approve, then runs each step and proves it worked.

```text
You will set up a new Project from the baseline Template with me, then prove it works. Work in six phases and do not skip ahead.

Rules
- Ask me one question at a time, each with your recommended answer. Ask only what you cannot decide or find out yourself; state what you decided.
- Never answer for me. Run no setup command until I approve the plan in phase 5.
- After every step, run its check and show me the output. Stop at the first failure and explain it. If two fixes for the same step fail, stop and ask me.
- Ask before anything that cannot be undone: creating the GitHub repo and pushing.
- Never skip or weaken a check, retry a flaky test, or commit a secret.
- When a step fails because of the Template or a Package, not the Project's own code (a fresh render's CI fails, a documented command errors), report it once the Project exists: `pnpm template-feedback --title ... --failing ... --expected ... --actual ... --create` files an issue on n8io/baseline with the release and Pieces filled in (no Project name or code). Show me its output without --create first. Then work around it in the Project's own files and carry on; a Template gap is no reason to stop.

Phase 1: prepare (changes nothing outside the clone)
1. Clone https://github.com/n8io/baseline into a folder beside where the Project will go (or ask me where my clone is), then run fnm use and pnpm install there. Read its docs/getting-started.md, docs/agents/project-create.md, apps/app/docs/agents/pieces.md and apps/app/docs/agents/context-create.md.
2. Check the tools and report each: node --version matches .node-version (Node 26), pnpm matches packageManager, docker info succeeds, git config user.name and user.email are set, and gh auth status. If you cannot push to GitHub from here (a cloud session), follow step 5 of project-create.md.

Phase 2: what I want to build
Ask about the product, not the technology. One question at a time, in my words, until you could explain it back: what it is and who uses it; the main things it keeps track of and what people do with them; whether people use it in a browser, call it as an API, or both; what must happen in the background, on a schedule or when something changes; anything it must connect to. Also ask where it will run (my home or a cloud, and why), who may sign in, and where its secrets live. Say it back in a few sentences and get my yes before going on.

Phase 3: the language
Before any stack or plan, establish the ubiquitous language with me (use a domain-modeling skill if you have one). List every noun and verb from what I told you. For each, propose one term and a one-sentence definition, name the words that mean the same thing and are not used (its Avoid list), and ask me about any word that means two things. Group the terms into bounded contexts: a context is where each term means one thing. Show the glossary and revise until I approve it. It becomes the Project's glossary: each context's CONTEXT.md under ## Language (the Template's CONTEXT.md holds the architecture terms). Code, Model and route names then follow these terms, and pnpm glossary-check enforces them.

Phase 4: propose a stack
Turn what I want, in those terms, into a proposal: the Project's name (kebab case) and one-line description; the bounded context and each Model, with the term from the approved glossary and the model-create options it needs (--pages when the UI stays, since a Project with the UI and no pages fails its browser tests; --seed; --cache; --live; --analytics; --schedule); and, for each Piece in pieces.md, keep or leave out with one plain-language reason tied to something I said. Show it as one list. I approve, deny or tweak any line; revise and show it again until I approve the whole of it. Choose a real production sign-in provider and who may sign in now, not after the first deploy. If the mcp Piece stays, ask whether Claude may only read, and put adding it as a custom MCP server in Claude (see its section in apps/app/docs/agents/pieces.md) in the plan with its own check. Then ask the last practical questions: the GitHub owner, or no GitHub for now. List anything still unknown or risky and get my decision on each.

Phase 5: the plan
Write numbered steps, each with its exact command and the check that proves it: render with pnpm app-create (--no-github, --without as I chose); the GitHub half; pnpm dev and loading the printed URL; the context's row in CONTEXT-MAP.md and pnpm format; pnpm context-create; every glossary term under its context's ## Language; pnpm model-create with my options; pnpm codegen --name <model>_create; pnpm check, pnpm test and pnpm run ci, plus pnpm test:e2e when the UI stays; the API calls from step 4 of getting-started.md; a branch, a commit and a pull request. Show the plan and wait for my approval.

Phase 6: do it
Run the plan in order, one step at a time, with its check. Once the Project is rendered, read its AGENTS.md and follow it from then on. Done means every check passed and the pull request is open. Finish with a summary of what now exists, the pull request URL, and what I do next.
```

</details>

## 1. Make the Project

```sh
git clone https://github.com/n8io/baseline && cd baseline
fnm use && pnpm install
pnpm app-create --name invoices --description "Billing for our customers"
```

You get `./invoices`: the newest Template release, committed, with a private GitHub repo and its ruleset. Add `--no-github` to skip the repo (`--github-only` does that half later); `--without ui,cache` leaves pieces out from the first commit. More: [project-create.md](agents/project-create.md).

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
pnpm model-create invoice invoice --bare --pages --seed
pnpm codegen --name invoice_create
```

`model-create` writes the Model (`id`, a unique `name`, `createdBy`, timestamps), its table, Use cases, HTTP routes, tests and an Event, wires them in, then runs `pnpm check` and `pnpm test`. `--bare` is the core; `--pages` adds its list and detail pages (a Project with the UI needs them); `--seed` adds development rows. Fields listed after the Model, as in `invoice invoice dueOn:date amount:number`, take the place of `name`. `codegen` writes the migration from the table. Shape the Model in `src/contexts/invoice/domain/invoice.ts` and its table in `adapters/outbound/invoice-table.ts`, then run `pnpm codegen --name <what_changed>` again. More: [context-create.md](../apps/app/docs/agents/context-create.md).

## 4. Call it

With `pnpm dev` running, ask the memory issuer for a token (the dev client `dev-client`), then use the API:

```sh
U=http://localhost:<port>   # the port `pnpm dev` printed
T=$(curl -s $U/auth/token -H "origin: $U" -d grant_type=client_credentials -d client_id=dev-client | jq -r .access_token)

curl -s -XPOST $U/api/v1/invoices -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"name":"INV-1"}'
# {"id":"invoice_01m9…","name":"INV-1","createdBy":"dev-client",…}
curl -s -XPOST $U/api/v1/invoices -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"name":"INV-1"}'
# {"type":"urn:baseline:problem:invoice-name-taken","status":409,"title":"Conflict","code":"InvoiceNameTaken"}
curl -s -X QUERY $U/api/v1/invoices -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"limit":10}'
```

A read with input is `QUERY` with a JSON body ([api.md](../apps/app/docs/agents/api.md)). `/api/v1/docs` is the same API as an interactive reference, and `pnpm api-smoke` calls every read that needs no input.

## 5. Use the Packages

A Project depends on the Packages for the pieces it kept and wires each once, so you use them from your contexts. Open `src/contexts/invoice/application/invoice-create.ts`: it uses five.

| Package    | In that file                                                             | What it gave you                                                      |
| ---------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `authn`    | `actor: Actor`                                                           | Who is calling, as one Actor for a user or a machine client           |
| `id`       | `idCreate("invoice")`                                                    | `invoice_01m9…`: another Model's id fails to parse as this one        |
| `postgres` | `ports.invoiceTransaction(…)`                                            | The insert and the Event commit together or not at all                |
| `queue`    | `transaction.invoiceEvents.publish({ name: "invoice.created", key: … })` | The Worker delivers it to each Event handler, in order per Event key  |
| `result`   | returns `Result<Invoice, InvoiceNameTakenError>`                         | The duplicate name above is a value that becomes a 409, never a throw |

The rest you turn on per Model, or read from the one wiring file:

| I want…                               | Do                                                                                                                                 | Package                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| a cached read, pages that update live | `pnpm model-create invoice receipt --bare --cache --live`                                                                          | [`cache`](../packages/cache), [`live`](../packages/live) |
| to track what an Actor did            | `--analytics` on `model-create`                                                                                                    | [`analytics`](../packages/analytics)                     |
| to react to another context's Event   | A handler in `adapters/inbound/`, listed in the context's `index.ts` ([events.md](../apps/app/docs/agents/events.md))              | [`queue`](../packages/queue)                             |
| a log line                            | `const logger = loggerCreate(); logger.info({ invoiceId }, "Invoice archived")` ([logging.md](../apps/app/docs/agents/logging.md)) | [`logger`](../packages/logger)                           |
| a feature flag                        | Declare it in `src/flags.ts`, read it with `flags.get("name")` ([feature-flags.md](../apps/app/docs/agents/feature-flags.md))      | [`feature-flags`](../packages/feature-flags)             |
| a Schedule                            | `--schedule` on `model-create` ([schedules.md](../apps/app/docs/agents/schedules.md))                                              | [`queue`](../packages/queue)                             |

Telemetry, health probes, shutdown, the error tracker and the SDK are wired for you and need nothing from a context. Each Package's README lists its exports and a tested example; the full list is in the [root README](../README.md#packages).

## 6. Keep going

| Task                             | Command                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| Lint, format check and typecheck | `pnpm check`                                                                         |
| Unit tests, on memory adapters   | `pnpm test`                                                                          |
| Most of CI before you push       | `pnpm run ci`                                                                        |
| Take out a piece you don't use   | `pnpm piece-remove <piece>` ([pieces.md](../apps/app/docs/agents/pieces.md))         |
| Pull the newest Template release | `pnpm template-upgrade` ([walkthrough](../apps/app/docs/agents/template-upgrade.md)) |

Commit your first context on a branch and open a pull request ([project-create.md](agents/project-create.md), step 7). Your agent starts at the Project's [`AGENTS.md`](../apps/app/AGENTS.md).
