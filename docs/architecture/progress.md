# Architecture entropy progress

Living tracker for the "reduce architectural entropy" initiative. Each round: scan, find entropy, check real callers, pick the lowest-complexity option, add a baseline test, migrate every caller, delete the replaced code, review, verify, add an anti-regression check, record here.

Decisions made along the way go in [docs/adr](../adr/README.md). Items needing product decisions or a breaking migration go in the pending list below, not in a PR.

## Round 0: survey (2026-11-28)

Inventory from the `claude/project-thread-pc34lm` branch at 49d7f42:

- 19 Packages in `packages/`: analytics, authn, cache, cli, error-tracking, feature-flags, health, http, id, live, logger, postgres, queue, redis, result, sdk, shared, shutdown, telemetry.
- The Template is `apps/app` (contexts `foo`, `apps/app/src/ui`, `apps/app/scripts` with 93 files, `apps/app/clients/{cli,sdk}`).
- Governance: 12 ADRs in `docs/adr/`, root `AGENTS.md` and `CONTEXT.md` plus `CONTEXT-MAP.md`, per-area guides in `docs/agents/`.
- Architecture rules are enforced by `apps/app/architecture-test-rules.ts` (A-numbered rules) and Biome GritQL plugins in `apps/app/lint-plugins/`.

Open items already decided by Nate, not to re-open:

- Package renames and splits (authn, feature-flags, #654) deferred to the next major.
- Version packages PR #698 on hold until Nate asks.
- Epic #652 hill-climb belongs to the "Rate the codebase" thread; coordinate, do not collide.

## Architecture map (from the round 0 scans)

- Packages: no dependency cycles. Every declared workspace dependency is imported. Leaves: id, logger, result, shared. `shared` holds cross-package helpers (integer and connection asserts, time limits, vendor-key refusal, keep-alive).
- Template: `domain` imports no adapter, `application` imports no adapter. Inbound adapters and the UI import a few domain values (predicates, the error-status map). All env reads go through `ENV`, and no `process.env` appears in `src/`.
- Scripts: `argsParse` and `processRun` are the shared helpers. `template-render-*` imports nothing local by design, so a template upgrade can load it from a release alone.
- Toolchain: vitest, tsconfig and Biome have shared bases (the Template's copies stand alone on purpose, because a rendered Project has no root). Stryker configs repeat one block 19 times.

## Optimization task pool

Ordered by value over risk. Batches land as commits on PR #741.

| #   | Task                                                                                                                                                           | Status                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1   | One argument parser for every script, lint ban, `processRun` copy drift test                                                                                   | done (batch 1)                                                                                  |
| 2   | Packages: throttled warn and counter in cache and live into `shared`, Redis on the shared URL and vendor-key checks, one queue stop-options constant           | done (batch 2)                                                                                  |
| 3   | Template: UI error-type literals tied to the domain by type, one list-limit definition, typed UI paths, CSP nonce contexts                                     | done (batch 3)                                                                                  |
| 4   | Toolchain: one Stryker base, one mutation vitest helper, mutation matrix drift test, stale config                                                              | done (batch 4)                                                                                  |
| 5   | Packages: four copies of a test logger recorder (redis, postgres, live, queue) into one `@n8io/baseline-logger/testing` helper                                 | done (batch 5)                                                                                  |
| 6   | Packages: two ways of closing an HTTP server (http polls idle connections, health closes all once); pick one, likely in `shared`                               | kept: health closes probe connections at once on purpose, http drains                           |
| 7   | Packages: one `AbortSignal.timeout` constant and a bounded-close helper (analytics, error-tracking, feature-flags)                                             | kept (see round 2)                                                                              |
| 8   | Template: one error-to-status path (the `foo-error-status` map, `httpErrorHandle`, the hard-coded 404 in `server.ts`)                                          | kept: `/assets/*` 404 is a bare uncacheable text on purpose; API 404s already share one handler |
| 9   | Template: route and doc paths (`/api/v1/openapi.json`, `/api/v1/docs`) written in more than one file                                                           | done (batch 6)                                                                                  |
| 10  | Template: logger created at module scope in five entry files; boot-failure exit repeated in server and worker                                                  | boot exit done (batch 6); module-scope loggers kept, one per entry process                      |
| 11  | Template: memory-database refusal in four places (env, connections, migrate, seed)                                                                             | kept: four different rules (dev-only env, Worker-only, migrate no-op, seed local-only)          |
| 12  | Toolchain: one workflow setup (checkout, pnpm, Node) repeated about 10 times; a composite action or anchors as in `app-ci.yml`                                 | done (batch 8)                                                                                  |
| 13  | Toolchain: Postgres and Redis versions in `compose.yaml` without digests, outside `service-images-bump.ts`                                                     | done (batch 7)                                                                                  |
| 14  | Packages: nine internal one-line `*-logger-default.ts` files that each call `loggerDefaultCreate()`; check why each package needs its own, then inline or keep | kept: each holds its Package's one lazily built logger (state, not forwarding)                  |
| 15  | Enforce the Package graph: no cycles, every import declared, `shared` dependency-free                                                                          | done (batch 7)                                                                                  |

Looked at and kept, with the reason:

- The `processRun` copy in `template-render-process.ts`: required, because a template upgrade loads that module alone. It now has a drift test.
- About 14 inline `package.json` reads in scripts: a helper would wrap one line, so it fails the deletion test.
- Four npm wait loops: each checks a different thing (fetch, `npm view`, tarball HEAD) with different limits, so merging them would merge different semantics.
- Six JSON parse-with-fallback variants in packages: each returns a different fallback the caller relies on.
- `apps/app/tsconfig.json` and `apps/app/vitest.config.ts` not extending the root: a rendered Project has no root.
- The barrel files in `apps/app/scripts` (`pieces.ts`, `template-render.ts`): each is the public entry for its module group.

## Round 2 task pool (authn, observability, errors, data access, UI)

| #   | Task                                                                                                                                   | Status          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 16  | Template: foo scope strings defined once in the domain (today `fooScopes` plus literals in the predicates)                             | done (batch 9)  |
| 17  | Template: stale-archive and bar-create do not invalidate the foo cache the way update and delete do; check for a stale read and fix it | done (batch 9)  |
| 18  | Template: two transaction guards (postgres Package Proxy and `transaction-ports-guard.ts`)                                             | kept (batch 9)  |
| 19  | Template: own cursor codec (`src/cursor.ts`) beside the postgres Package's `postgresKeysetCreate`                                      | kept (batch 9)  |
| 20  | Docs: authn.md describes an `actor.kind` predicate the Template does not have                                                          | done (batch 9)  |
| 21  | UI: repeated page shell, heading and field-error markup; two error paths (`data()` versus raw throw); `"ValidationFailed"` literal     | done (batch 10) |
| 22  | Packages: drift test for the feature-flag evaluation log record copied in telemetry and feature-flags                                  | done (batch 11) |

Looked at and kept in round 2:

- `sendTimeoutMs` (analytics, error-tracking) and `closeTimeoutMs` (feature-flags, error-tracking) share values but belong to different vendors, so each can be tuned alone. Sharing them would couple unrelated Packages. This closes task 7.
- `queueStopOptions.timeout` has no unit suffix because it is pg-boss's own option name.
- Use cases that take an `Actor` and do not read it keep one signature for every Use case.
- The `*Seconds` option names in queue and authn mirror the vendor or cookie field they set.
- The two transaction guards do different jobs: the postgres Package guards the raw client, and the Template's `transactionPortsGuard` guards the ports, memory adapters included, with a clearer message. Each now names the other. This closes task 18.
- The Template's `cursor.ts` is a cursor codec plus its memory twin; `postgresKeysetCreate` only builds the SQL `where` and `orderBy`. They are not copies. This closes task 19.
- Two `fooErrorThrow` copies in the list and detail pages stay, because model-create copies only those pages.
- Bar create changes nothing that `fooGet` caches, so it clears no foo cache entry.
- The fake npm registry in `test/app-create.test.ts` and the Template's `npm-tarballs-wait.test.ts` stay apart: the Template copy must stand alone.

## Round 3 task pool

| #   | Task                                                                                                                       | Status          |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 23  | Template tests: seven child-process spawns each spell `{ ...process.env, __VARLOCK_ENV: undefined }`; two had forgotten it | done (batch 12) |
| 24  | readme-svg generators each spell the moving-dot `<circle><animateMotion>` markup and keyTimes math (10 files)              | done (batch 15) |
| 25  | feature-flags.md says A34 reads flag names; A33 does                                                                       | done (batch 14) |
| 26  | feature-flags tests copy one OTel log-provider stub three times                                                            | done (batch 16) |
| 27  | authn and live `index.test.ts` copy the import-scan helper and say "keep the two in step"                                  | done (batch 16) |
| 28  | root tests copy `sourcesRead`, `repoRoot` (10 files) and `testOnlyIs`                                                      | done (batch 14) |
| 29  | cache and live tests copy `depsCreate` (fake clock plus warn capture)                                                      | kept (batch 13) |
| 30  | cli tests copy `cliRun`, the temp config dir and the unreachable URL                                                       | done (batch 13) |
| 31  | `api-smoke.ts` spells `/api/v1/openapi.json` three times                                                                   | done (batch 14) |

Round 3 kept: task 29's two `depsCreate` helpers return different shapes (cache nests `deps`, live spreads `logger` and `now` flat) and fit two Packages with no shared test export; sharing them would need a new public export in a third Package for six lines, which adds more coupling than it removes.

## Pending confirmation (needs Nate)

- None. The #654 splits shipped in the Version packages PR #743. `httpServerKeepAlive` stays deprecated until the next batched major, so http does not get a major of its own.

## Log

- 2026-11-28: survey recorded; task pool created; first scan is task 1.
- 2026-11-28: batch 1 pushed (ca858a7, 5066119). Scans of the Packages, Template and toolchain recorded above. Batches 2 to 4 started in parallel worktrees.
- 2026-11-28: batches 2 (c4d2ec7, e4ba477, f213f04), 3 (675fea3) and 4 (c5f2173, 37afc33) reviewed and pushed. Dropped as not the same semantics: the Redis vendor-key denylist versus the shared allowlist, and the stale-looking `stryker-setup-*.js` ignore (Stryker writes those files). Fixed in passing: Postgres URLs with an upper-case scheme were refused.
- 2026-11-28: batches 5 (9bc8d0a, a9b903a) and 6 (aa21a6f, a916d50) reviewed and pushed. Batches 7 and 8 started.
- 2026-11-28: batch 7 (38b79c5, 592c3d2) and batch 8 (b0e3aa4) reviewed and pushed. CI caught a missing A30 `// mutates:` note in batch 5 (fixed in cc151c7); since then every batch runs the whole root test folder before it is pushed. Round 2 scan started: authn and permissions, observability, errors and retries, data access and caching, UI.
- 2026-11-28: batches 9 (0fa4f9d), 10 (80c39f5) and 11 (7fc3ac1) reviewed and pushed. Batch 9 found a real stale read: the stale-archive Schedule left the cached Foo showing no archive date; `archiveStale` now returns ids and the Use case clears them. The piece-marker budget went from 96 to 97 for that one cache block. Its integration run then exposed two spawning tests that reused the worker's resolved env (ebd8192), which became task 23.
- 2026-11-28: batches 12 (child-env helper and a Grit rule against `__VARLOCK_ENV` elsewhere), 13 (cli test helper; `depsCreate` kept) and 14 (root test helpers, the A33 doc fix, one `openapiPath` in api-smoke) reviewed and pushed. CI caught a type error the batch 9 fix caused in generated contexts: `ok()` carries no error type, so the stale-archive transaction now names its types (fe2772f). Tasks 26 and 27 wait for #741 and the #654 splits.
- 2026-11-28: batch 15 (3bb5e81) pushed; CI green at 1b11313 (47 passed, 3 skipped). Round 3 found only test-helper and diagram copies, so the high-value pool has converged. Left: tasks 26 and 27 (after #741 and the #654 splits) and the pending items above, which need Nate.
- 2026-11-28: Nate decided the three pending items: queue metrics renamed to OpenTelemetry names with one `<package>-scope.ts` meter scope per Package (breaking, queue major); Foo create stays open with no scope (documented in the foo CONTEXT.md entry for Bar); `httpServerKeepAlive` deprecated in favour of `sharedKeepAlive`, still exported until the next major.
- 2026-11-28: batch 16 after the #654 splits. feature-flags-server's three tests share `featureFlagsServerTestLogsCapture`, which also drops the provider in place before, so a second test file in one process records into its own lists. authn and live `index.test.ts` share `test/entry-imports-reach.ts`. The split added one more copy (authn-server's test helpers copy authn's secret and memory options), now held equal by `test/copies-in-step.test.ts`, which also fails on any new "keep the two in step" copy without a drift test.
