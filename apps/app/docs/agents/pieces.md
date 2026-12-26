# Pieces of the stack

Read when a Project should remove a piece of the stack it does not use, or take one back, or when writing code that uses a piece. Remove one with `pnpm piece-remove <piece>`. Add one to the Template with `pnpm piece-add <piece>` (see [Adding a piece](#adding-a-piece)).

A piece's code sits mostly in whole files: `src/connections.ts` opens each piece's connection through the piece's own file (`src/database-open.ts` for Postgres, `src/redis-open.ts`, `src/cache-store-open.ts`, `src/live-hub-open.ts`, `src/queue-open.ts` (which opens `src/events-open.ts`), `src/analytics-open.ts`, `src/error-tracking-open.ts`, `src/feature-flags-open.ts`; the API reference page is `src/api-reference.ts`), and each Model's piece behaviour is tested in a file of its own (`application/<model>-use-cases-<piece>.test.ts`; the queue's Events in `adapters/outbound/<model>-transaction.postgres.test.ts`). The rest sits in blocks that run from a `// piece-start: <piece>` line to its `// piece-end: <piece>` line (`#` in YAML and ignore files). Removing a piece deletes those files and blocks, its dependencies, and the imports nothing uses any more. `pnpm context-create` and `pnpm model-create` see that a piece's package is gone and leave the piece out of every new context and Model.

## How to remove a piece

1. Start clean: `git status` shows nothing to commit. The command refuses otherwise.
2. Run `pnpm piece-remove <piece>` from the Project root, with the piece named under its heading below. It deletes the piece's files and blocks (and a test file left with no test), edits the files that cannot hold markers, removes its packages and the unused imports, runs `pnpm check`, and never commits. It refuses an order that cannot work and says what to remove first.
3. Run `pnpm test` and `pnpm build`. Both must pass. Then drop what `README.md` says about the piece: the command does not edit Markdown.
4. Commit as "Remove <piece>", alone, so the commit can be reverted later.

## If it fails

When `pnpm check` fails after the removal, the command undoes it (the tree is as you left it, packages reinstalled), lists the files the check names, and exits 1. Those files use the piece outside its markers. Wrap each piece's code in its own `// piece-start: <piece>` and `// piece-end: <piece>` lines, as the Template does, and run the command again. If you cannot, or this Project keeps the piece, list it in `piecesKept`. When the package manager itself fails (`pnpm remove`, `pnpm add` or `pnpm install`: registry, network), the command says so, undoes the removal the same way and exits 1; run it again.

Rules for code that belongs to a piece, so the removal stays clean:

- Put it in a whole file named for the piece (`<model>-use-cases-<piece>.test.ts`, `adapters/outbound/<model>-<piece>.ts`) where you can, and in blocks only where it shares a file.
- A variable or parameter used only inside a block must be declared inside it, or it is unused once the block goes. An import is never inside a block: piece-remove deletes the imports nothing uses.
- Blocks of different pieces may nest; they may not cross. Biome sorts imports and exports and can pull a block apart: put a block's exports in their own group, after a blank line and a comment, below the file's other exports, as a context's `index.ts` does. `structure.test.ts` fails on a start without its end, and on blocks that cross.
- Never wrap an import line in markers: Biome sorts imports and would carry one into or out of a block. Add a new import with the imports above the file's first `piece-start:` line, and an import only a piece uses to that piece's own file. When `pnpm format` has pulled a block apart (`structure.test.ts` or piece-remove says the markers do not balance), move the imports it carried back above the first marker and put each `piece-start:` and `piece-end:` line back around the code it held, then run `pnpm format` again and check the blocks are still whole.
- A page that uses live updates carries them in `live` blocks (see the `*-detail.tsx` pages in `src/ui/routes/`), so removing `live` leaves the page.

## Keeping every piece removable

`pnpm piece-check [piece...]` runs `pnpm check` and `pnpm test` on `HEAD` unmodified and, when they fail, reports only "fix the tree first", so a broken tree blames no piece. It removes each installed piece on its own throwaway worktree of `HEAD` and runs `pnpm check` and `pnpm test` on the result, so new code that forgets its markers fails here instead of on the day someone removes the piece. A piece that goes after others, such as `redis`, is checked once, after the last removal: the others have checks of their own. The unmodified tree is checked first, alone, which also fills the pnpm store; then the pieces are checked two at a time (more at once fight over the CPUs and run slower); each piece prints one result line, and a failing piece's output is printed at the end. A check that crashes, is killed (often out of memory), whose install fails or whose removal's `pnpm remove`, `pnpm add` or `pnpm install` fails (registry error, network) is reported as "could not be checked" and blames no piece: run it again. The `pieces` check of `app-ci.yml` runs it on every pull request, and `ci / gate` waits for it: one `piece (<name>)` job per piece runs `pnpm piece-check --skip-tree <name>` (the tree is already checked by `check` and `unit`), and `pieces` passes when all of them did. A new piece also goes in the matrix of `app-ci.yml` (`test/app-ci-pieces.test.ts` fails until it does). `redis` and `queue` are checked after the cache and live updates, and `sdk` after `cli`; `queue` is skipped, with a note, while an Event handler exists.

A Project that will never remove a piece lists it in `.template.json`: `"piecesKept": ["live", "cache"]`. `piece-check` skips it, and new code needs no markers for it. Decide that once, on purpose; the Template's own pieces stay removable.

A Project's own file that belongs to a piece, such as a test of the pages under `test/ui` or an integration test of analytics, is listed in `.template.json` too, so `pnpm piece-remove` and `piece-check` delete it with the piece: `"pieceFiles": { "ui": ["test/ui"], "analytics": ["test/integration/observability-analytics.test.ts"] }`. Paths are from the Project root and tracked by git (the undo of a failed removal restores only tracked files); a folder goes whole. List them there, never in `scripts/pieces-names.ts`: the Template owns that script, so each release that changes that script conflicts with lines you added to it, and a Template script copied over yours drops them. An unknown piece or a path outside the Project makes both commands stop and say which entry is wrong.

`pnpm template-upgrade` renders both releases with the pieces this Project removed already removed (found by their missing package in `package.json`, or for `cli` its missing folder), so a removed piece's package, files and lines do not come back, and it deletes any file the new release lists for that piece. If a piece's lines still conflict, commit the upgrade, run `pnpm piece-remove <piece>` again, and resolve a conflict on a deleted file by keeping it deleted.

## Adding a piece

`pnpm piece-add <name>` (from `apps/app`, with a lowercase hyphenated name such as `error-tracking`) adds a piece to the Template in one step. It writes, and nothing else:

- the piece's entry in `scripts/piece-manifest.ts`: its name, the packages it adds (`@n8io/baseline-<name>`), its open file and its use-case tests. The manifest is the one list of the Pieces: `pieceNames`, `pieces` and `pieceRemovals` read it, `test/app-ci-pieces.test.ts` holds the matrix to it, and model-create reads each piece's `template` files from it;
- its row at the end of the `piece` matrix of `.github/workflows/app-ci.yml`, so it gets its own `piece (<name>)` job;
- its section at the end of this file, with its `pnpm piece-remove` line and a placeholder sentence to replace;
- its own file, `src/<name>-open.ts`, an empty module the piece's own code goes into.

It refuses a name that is taken, or a file it cannot find, before writing anything. It never commits.

Then, by hand: add the piece's package (`pnpm add`, or a workspace package), write its code, put its `piece-start:` blocks around the code it shares, describe the piece in its section (the placeholder line says what), and run `pnpm piece-check <name>`, `pnpm check` and `pnpm test`. A piece needing a removal step beyond its lists (a script to edit, or a refusal) adds a hook in `scripts/pieces-removals.ts`.

## How to add a piece back

`git revert` the "Remove <piece>" commit, run `pnpm install`, then follow the piece's steps below for each context created after the removal. Add Redis back before the cache or live updates.

## UI pages

`pnpm piece-remove ui`

The React Router pages, their components and styles, and the Vite dev server. The API, sign-in, live update streams and the Worker stay. Without UI pages, `src/server.ts` serves its Hono app with `@hono/node-server`, Vite builds it into `build/server/index.js` as before, and `pnpm dev` runs it with `node --watch`.

Add the UI pages back: `git revert` the "Remove ui" commit. For each Model created after it, copy the `*-list.tsx` and `*-detail.tsx` pages and their tests from `apps/app/src/ui/routes/` of the Template release named in `.template.json`, renamed to the Model, and add their lines at the `wiring:` markers in `src/ui/routes.ts` and `src/ui/context.ts`.

## Live updates

`pnpm piece-remove live`

The live update streams (`/live/<model>/<id>`, `@n8io/baseline-live`), each Model's live updates port, its send Use case (`application/<model>-live-send.ts`) and the Event handlers that call it after a change (`adapters/inbound/<model>-live-handlers.ts`). Redis stays for the cache; once both are gone, [Redis](#redis) can go too.

Add live updates back: `git revert` the "Remove live" commit. For each Model created after it, copy every `piece-start: live` block, the `adapters/inbound/*-live-routes.ts` file and its test, `application/*-live-send.ts`, `adapters/inbound/*-live-handlers.ts` and `application/*-use-cases-live.test.ts` from the example context in `apps/app/src/contexts/` of the Template release named in `.template.json`, renamed to the Model, with its route inside the `piece-start: live` block of the context's `index.ts`.

## The cache

`pnpm piece-remove cache`

The cache store (`src/cache-store-open.ts`), each Model's cache port and its adapter (`adapters/outbound/<model>-cache.ts`), the read-through in its get Use case, the clear Use case (`application/<model>-cache-invalidate.ts`) and the Event handlers that call it after a change (`adapters/inbound/<model>-cache-handlers.ts`). Every get then reads the database. Live updates and Redis stay.

While you keep it: how a cached read can be stale, and why a failed cache call needs no catch, is in [data.md](data.md#cached-reads).

Add the cache back: `git revert` the "Remove cache" commit. For each Model created after it, copy every `piece-start: cache` block, the `adapters/outbound/*-cached.ts` file and its test, `application/*-cache-invalidate.ts`, `adapters/inbound/*-cache-handlers.ts` and `application/*-use-cases-cache.test.ts` from the example context in `apps/app/src/contexts/` of the Template release named in `.template.json`, renamed to the Model.

## Redis

`pnpm piece-remove redis`

The Redis connection (`@n8io/baseline-redis`, `src/redis-open.ts`), `CACHE_URL` and `REDIS_HOST_PORT` in the env files, and Redis in `compose.yaml`. The cache and live updates both run on it, so remove them first; the command refuses while either is installed.

Add Redis back: `git revert` the "Remove redis" commit, before you add back the cache or live updates.

## The queue and the Worker

`pnpm piece-remove queue`

The queue (`@n8io/baseline-queue` on pg-boss), each context's Domain events and its Schedules, the Worker (`src/worker.ts`, its `compose.yaml` entry and its image entry), and the `blocked-keys` command (`src/blocked-keys.ts`). Each context's transaction becomes a plain Postgres transaction, and its Use cases stop publishing. The API, sign-in, the pages, live updates, the cache and anti-corruption layers stay; an ACL reads in process and runs in the server. The cache and live updates follow each change through its Event, so they go first: the command refuses while either is installed, and their Event handlers go with them. A Project with its own Event handlers removes them first too; the command refuses while any is left outside a test.

The command also drops the `SCHEDULE_*` overrides from `.env.schema`, takes the Worker out of `pnpm dev` and drops the `blocked-keys` script. `pnpm check` then regenerates `src/env.d.ts`.

Add the queue and the Worker back: `git revert` the "Remove queue" commit. For each Model created after it, copy every `piece-start: queue` block and the `adapters/inbound/*-schedule.ts`, `adapters/inbound/*-schedule.test.ts`, `adapters/outbound/*-transaction.postgres.test.ts` files from the example context in `apps/app/src/contexts/` of the Template release named in `.template.json`, renamed to the Model, and add its schedule at the `schedules` and `schedule-definitions` markers in the context's `index.ts` and its `SCHEDULE_*` line at the one in `.env.schema`. Once per context, also copy `adapters/outbound/index-queue.test.ts` and add `...<context>Schedules` at the `schedules` marker in `src/migrate.ts`.

## Analytics

`pnpm piece-remove analytics`

Analytics events sent to OpenPanel (`@n8io/baseline-analytics`, `src/analytics-open.ts`), the browser side (`AnalyticsBrowser` and its `src/ui/analytics-*` files, with the `analytics` blocks in `root.tsx` and `server.ts`), each Model's analytics port and the calls its Use cases make after commit, and the `OPENPANEL_` settings in `.env.schema` (and in `.env.production`, once you add it). Nothing else uses it, so it can go in any order.

The `OPENPANEL_` settings are optional, so a new Project deploys before it has an OpenPanel project; until `OPENPANEL_CLIENT_ID` and `OPENPANEL_CLIENT_SECRET` are set, events go to the debug log and are not sent. To send them, add `OPENPANEL_CLIENT_ID=infisical()` and `OPENPANEL_CLIENT_SECRET=infisical()` (and `OPENPANEL_API_URL` for a self-hosted OpenPanel) to `.env.production` and the secrets to the Infisical project. The browser sends with the client ID alone once that is set, and only from an origin listed under _Allowed domains_ in the OpenPanel project's settings; add your app's origin there or OpenPanel answers 401.

Add analytics back: `git revert` the "Remove analytics" commit. For each Model created after it, copy every `piece-start: analytics` block and `application/*-use-cases-analytics.test.ts` from the example context in `apps/app/src/contexts/` of the Template release named in `.template.json`, renamed to the Model.

## Error tracking

`pnpm piece-remove error-tracking`

Error reports sent to Sentry (`@n8io/baseline-error-tracking`, `src/error-tracking-open.ts`), the page's own error reports (`@sentry/browser`, `src/error-tracking-browser-open.ts`, `src/error-tracking-relay-routes.ts`), the upload of its source maps (`@sentry/bundler-plugins`, `src/error-tracking-source-maps-open.ts`) and `SENTRY_DSN` in `.env.schema` (and in any other env file you add it to). Code reports an error by logging it, so no context holds any of it, nothing else uses it, and it can go in any order. Errors are still logged after it goes.

It reports what is logged at error or fatal from the moment `src/connections.ts` opens it, and a crash once the entry point has its shutdown handle. A throw before that and `src/migrate.ts` report nothing. The logger decides what reaches it: `LOG_LEVEL=fatal` reports only crashes, and `silent` reports nothing.

Each page also loads Sentry's open source browser client after the first script and reports what breaks there: an uncaught error, an unhandled rejection, and an error a route's error boundary shows. It posts to `/error-reports` on the Server, rate limited like the API. The Server drops messages, typed values, queries and the IP address, logs the rest as one `warn` line under OpenTelemetry's `exception.*` names, so any log platform has it, and with `SENTRY_DSN` sends it to Sentry too. Without the `ui` piece the route stays, and nothing posts to it.

`SENTRY_DSN` is optional, so a new Project deploys before it has a Sentry project; until it is set, errors are only logged. To report them, add `SENTRY_DSN=infisical()` to `.env.production` and a `SENTRY_DSN` secret to the Infisical project.

For the source line in the page's error reports, a human adds a `BUILD_ENV` secret to the GitHub repository with three lines: `SENTRY_AUTH_TOKEN=`, an organization token from Sentry, and `SENTRY_ORG=` and `SENTRY_PROJECT=`, their slugs. `image-publish.yml` then uploads the page's source maps as it builds the image, and the image holds none. Without the secret nothing is uploaded, and a failed upload is logged and does not fail the build.

To report to another service, write its adapter for `ErrorTracking` and change `src/error-tracking-open.ts`, `src/error-tracking-browser-open.ts`, `src/error-tracking-source-maps-open.ts` and the `SENTRY_DSN` line. The pages, the route and the contexts do not name the vendor.

Add error tracking back: `git revert` the "Remove error-tracking" commit.

## Feature flags

`pnpm piece-remove feature-flags`

Feature flags read from LaunchDarkly or Flipt (`@n8io/baseline-feature-flags` and its `-server`, `-browser` and `-react` Packages, `src/flags.ts`, `src/feature-flags-open.ts`, `src/feature-flags-browser-open.ts`, the `/flags` route in `src/feature-flags-proxy-routes.ts`), the `LAUNCHDARKLY_*` and `FLIPT_*` variables in `.env.schema` (and in `.env.production`, once you add them), and Flipt's `flipt` service in `compose.yaml` with `deploy/flipt/`. Flags are declared once in `src/flags.ts`; `src/feature-flags-open.ts` (the Server) and `src/feature-flags-browser-open.ts` (the browser) are the only places the vendor is chosen, and `connections.featureFlags` is the instance every entry point shares. Code that reads a flag goes with the piece, so remove those reads first. No other piece uses it, so it can go in any order.

Read a flag per request: `featureFlagsForActor({ actor, featureFlags: connections.featureFlags }).get("exampleFlag")` builds a complete context for that Actor, and the handle is dropped with the request. Reads never throw: a slow or down flag service, a missing flag or a value of the wrong type returns the flag's declared fallback and logs why.

`LAUNCHDARKLY_SDK_KEY` is optional, so a new Project deploys before it has a LaunchDarkly project; until it is set, every flag answers its declared fallback and nothing connects. To use LaunchDarkly, add `LAUNCHDARKLY_SDK_KEY=infisical()` to `.env.production` and a `LAUNCHDARKLY_SDK_KEY` secret to the Infisical project, and create a context kind named `actor` in LaunchDarkly. To use Flipt, set `FLIPT_URL` and the `FLIPT_TOKEN` and `FLIPT_BROWSER_TOKEN` secrets ([deploy.md](deploy.md#flipt-as-the-feature-flag-service)); `FLIPT_URL` wins when both are set.

Rules for reading flags, adding a flag or a kind, and the browser and React wiring are in [feature-flags.md](feature-flags.md).

Add feature flags back: `git revert` the "Remove feature-flags" commit.

## API reference

`pnpm piece-remove api-reference`

The interactive API reference at `/api/v1/docs`: Swagger UI (`swagger-ui-dist`, named only in `src/api-reference.ts`) served from this app's own origin and reading `/api/v1/openapi.json`. Its Authorize button takes a bearer token, which the OpenAPI document declares in base code, so the document keeps its `bearer` scheme after the piece goes. The page and its two files answer without a token, in every environment, like the document; the exemption in `server.ts`'s "no Actor, no API" guard stays (the two paths live in `src/api-paths.ts`, which stays too), so without the piece `/api/v1/docs` is the API's JSON 404. The command also drops the `@scarf/scarf` line from `pnpm-workspace.yaml`. Nothing else uses it, so it can go in any order.

The page works under the Template's CSP unchanged: both script tags carry the request's nonce. Swagger UI's two `data:` icons stay blocked by `default-src`; do not loosen `img-src` for them.

Add the API reference back: `git revert` the "Remove api-reference" commit.

## The SDK

`pnpm piece-remove sdk`

The typed TypeScript SDK in `clients/sdk`, a package of its own (`<project>-sdk`) beside the app in the pnpm workspace. How to call it, add an Environment, regenerate it and publish it is in [clients.md](clients.md). The CLI runs on it, so remove `cli` first. The command:

- deletes `clients/sdk`, `clients/environments.json`, `scripts/sdk-generate.ts`, and `.github/workflows/clients-release.yml` and `scripts/clients-release.ts` (with its test and the two modules it imports, `scripts/clients-release-files.ts` and `scripts/clients-release-npm.ts`), which publish the SDK and the CLI;
- drops the `sdk-generate` entry from `package.json`'s scripts, the `orval` dependency, and the workspace `packages:` block from `pnpm-workspace.yaml`;
- leaves `pnpm-workspace.yaml`'s `esbuild: false`, `tsconfig.json`'s `clients` include, `biome.json`'s override for the generated `sdk.ts` and `.dockerignore`'s `clients` line: they match nothing without it.

Add the SDK back: `git revert` the "Remove sdk" commit, then run the `sdk-generate` script.

## The CLI

`pnpm piece-remove cli`

The Project's CLI in `clients/cli`, a package of its own (`<project>-cli`) whose command is the Project's name; [clients.md](clients.md) says how to try it. The command deletes the folder and drops its importer from `pnpm-lock.yaml`. Nothing else uses it, so it can go in any order, and it goes before `sdk`.

Add the CLI back: `git revert` the "Remove cli" commit, then run `pnpm install`.

## MCP

`pnpm piece-remove mcp`

A Model Context Protocol server beside the API, so an agent can use the Project's API as tools. `src/mcp-open.ts` mounts it from `@n8io/baseline-mcp` at `/mcp` (Streamable HTTP, `POST` only; a `GET` is 405) and its protected-resource metadata at `/.well-known/oauth-protected-resource/mcp` (RFC 9728). The tools are built from `/api/v1/openapi.json` on the first request: a tool's name is the operation's `operationId`, every read is a tool, and a write is one only when its `operationId` is in the `writes` list of the block in `src/server.ts`, which is empty by default. A tool runs the context's own route in process as the Actor the MCP's token names, so the Use case, its scopes and its validation are the API's. The token is read once, never forwarded, and never reaches a Use case.

It has its own sign-in. Its audience is its own URL (`APP_URL` with `/mcp`), made with the URL API; the API's `AUTHN_AUDIENCE` is refused here and this one there. A missing or bad token gets 401 with `WWW-Authenticate: Bearer resource_metadata="<url>"`; a request that names another `Origin` gets 403; each request counts against the API's per-Actor rate limit. No env var is added: the issuer is `AUTHN_ISSUER_URL`, and with the memory issuer (`memory://`, development and test) the app is its own issuer.

A model reads every byte, so the server keeps them few (`mcpBudget` in `@n8io/baseline-mcp`): a description is one sentence, a schema keeps only what builds a call, a result drops `null` fields and is cut at 12000 bytes with a marker, and a list tool returns 20 items unless the client passes `limit`. `test/integration/mcp-budget.test.ts` fails when one tool takes more than 800 bytes in `tools/list`; give one that needs more, such as a call with a nested body, its own number in `toolBytes` there. The whole list has no limit, because it grows with the API; set `toolsBytes` in that test to hold it to one.

Each request is traced: one SERVER span per MCP request, named `{mcp.method.name} {tool}` (`tools/call widgetGet`, `tools/list`; a method or tool the server does not have is `_OTHER` or left out of the name), in the OpenTelemetry MCP convention (`mcpTelemetryAttributes` in `@n8io/baseline-mcp`). It is a child of the `POST /mcp` span, or of the trace in the message's `params._meta`; a failed tool sets `error.type` to `tool_error`, a JSON-RPC error to its code. Each in-process API call (`mcpTelemetryApiRun`) is a child span, named by the route that answered, so the route never renames the MCP span.

### Connect Claude

To add `/mcp` as a custom MCP server in Claude, with any issuer, check each line:

1. **The issuer is public.** `AUTHN_ISSUER_URL` is an issuer Claude can reach; the memory issuer (`memory://`) is for development and test only.
2. **Client registration.** Claude registers itself, in the order [Anthropic documents](https://claude.com/docs/connectors/building/authentication): a Client ID Metadata Document (the issuer fetches it), Dynamic Client Registration (the issuer exposes a `registration_endpoint`), or a client id and secret you create and paste into Claude. Turn on the one your issuer supports; with neither, use the pasted credentials.
3. **Callback.** Allow `https://claude.ai/api/mcp/auth_callback` on the issuer's OAuth app (see [Anthropic's authentication page](https://claude.com/docs/connectors/building/authentication)), and `https://claude.com/api/mcp/auth_callback` too, which Anthropic has said may replace it.
4. **Audience.** The access token's `aud` claim must hold the MCP's own URL, `APP_URL` with `/mcp` (RFC 8707, the `resource` Claude sends). The MCP checks `aud` whatever `audienceClaim` the API uses, and refuses the API's audience.
5. **Scopes.** The MCP advertises none while its `writes` list is empty, so allow only the issuer's default sign-in scopes. To expose a write, list it in `mcpWrites` in `src/server.ts` and the scope it needs in `mcpScopes`, and define that scope at the issuer. Name only scopes the issuer defines: many issuers refuse the whole sign-in with `invalid_scope` over one they do not know.
6. **Who may sign in.** A valid user token from the issuer is an Actor, and reads need no scope, so the issuer decides who gets one: assign users or groups to the app there (Entra "assignment required", Okta app assignment, Clerk organization membership) and keep sign-up closed. To enforce it in the app too, have the issuer grant a scope for this app and require it in `actorFromClaims`; the Template ships no list of user ids, and a Project may add its own check there.

With Clerk as the issuer, turn on Dynamic client registration in its OAuth applications settings, then add the server in Claude with the URL `APP_URL/mcp`.

The piece is `src/mcp-open*.ts` with their tests, `test/integration/mcp.test.ts`, `test/integration/mcp-budget.test.ts` and `test/integration/mcp-telemetry.test.ts`, one block in `src/server.ts` and the `@n8io/baseline-mcp` dependency. Nothing in the API imports any of it, so removing it changes no route, schema or Use case, and `pnpm piece-check mcp` proves the Project still passes `pnpm check` and `pnpm test` without it. It can go in any order.

Add the MCP back: `git revert` the "Remove mcp" commit, then run `pnpm install`.
