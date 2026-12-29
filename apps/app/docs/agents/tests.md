# A context's tests

Read when writing or deleting a context's tests. A context has one interface, its `index.ts`, and its tests go through the same entry its callers do.

## Through the interface

Build the context the way the entry points do, on memory connections, and drive what it hands back:

```ts
const connections = await connectionsOpen({ role: "publisher" });
const { useCases } = contextsCreate(connections).invoiceContext;
```

- Call `useCases`, or mount `routes` on a Hono app, or run a `schedules` entry or a `seeds` entry. Run an Event handler from `handlers` with `queueTestConsumerRun`.
- Assert on what the call returns and on what a later read returns (`invoiceGet` after `invoiceUpdate`), never on a memory adapter's state.
- A context that reads another gets it from `contextsCreate`, so its test needs no fake of the upstream.
- To set the time, spread a memory clock into the connections: `{ ...connections, clock: clockMemoryCreate(now) }`, then `clock.set` or `clock.advance`. It stands still between calls, and ids made in one instant are in random order: `clock.advance(1000)` after each create in a test that reads newest first.
- Write cases with `it`, not `test`.
- No `vi.mock`, `vi.fn`, `vi.spyOn` or fake timers: a hand-written double on a connection is the one way to see what leaves a context, and the memory clock the one way to move time.
- To see what leaves the context, spread a recording double into the connection it leaves through: an `analytics` that keeps what `track` gets, a `liveHub` that keeps what `send` gets, a `cacheStore` that counts hits. A failing double (a `cacheStore` that throws) tests that the change still goes through.
- Domain events need a real queue: test them in `*-transaction.postgres.test.ts` through `contextsCreate` on `connectionsOpen({ role: "publisher", urls: { cache: "memory://", database } })`, after subscribing stand-in Event handlers.
- A test that reads an app file declares it (`import.meta.glob([...], { query: "?raw" })`) or says `// Reads and runs no file of the app`; `structure.test.ts` fails one that does neither, and any test outside `src/`, `scripts/`, `test/` or the app root.
- Context test files share one import graph (`isolate: false`): keep the modules they share free of state a test changes.

## Shared helpers

A helper that several of a context's tests share, such as one that builds a valid row, goes in `src/contexts/<context>/testing/<model>-<thing>.ts`. It may import anything of its own context, memory adapters and a Package's `/testing` too, and A1, A19, A27 and A30 do not apply. It still follows A23's names, never imports another context (A6), and production code never imports it (A24).

## Past the interface

Only three kinds of test reach behind `index.ts`:

- A port with two adapters: the repository suite in `<model>-repository.contract.ts`, run on memory and on Postgres, and the transaction's commit and rollback.
- A race: two transactions interleaved on Postgres (`postgresTestInterleave`), which memory cannot show.
- An invariant no read can show, such as a Model's rows deleted with another's: drive it through the interface on Postgres, then look in the table.

Delete a test that only repeats an interface test, such as a test of one model function or predicate whose cases a Use case test covers, or a unit test of a thin adapter. Move a case it has that no interface test covers into the Use case test first.

## Integration runs on a busy machine

`pnpm test:integration` runs two vitest runs, and a flag reaches only the last one, so the limits come from variables that reach both: `INTEGRATION_MAX_WORKERS` (default one per CPU, at most 12: four use about 20 of Postgres's 100 connections), `INTEGRATION_TEST_TIMEOUT_MS` (5000) and `INTEGRATION_HOOK_TIMEOUT_MS` (20000, one server boot). Lower the workers and raise the timeouts together on a loaded or small machine; `test/integration/integration-limits.ts` reads them. A Server or Worker a test booted ends with the test run, also when the run is killed (`integration-parent-watch.ts`).

## Rules Biome checks

Biome checks the syntax and import rules, so `pnpm check` shows them. GritQL plugins in `lint-plugins/`, attached by `overrides` in `biome.json`, check A15 (`sql.raw`), A16 (span attribute keys), A26 (system time, `Math.random()` and `crypto.randomUUID()` in a Use case), A31 (a flag vendor's SDK, imported only by the feature-flags Package), A34 (a cast on a flag value), `parseArgs` from `node:util` outside `scripts/args.ts` (a script reads its command line with `argsParse`), `process.env`, a span started outside the telemetry Package, an import of `child_process` in a non-test `src/` file (`child-process`: the app starts no child process at runtime, so stop and ask; `scripts/` and tests may; a plugin, because an override replaces `noRestrictedImports` options and does not merge them), an error's `.message` on a span or in a log, `test()` instead of `it()`, the mock, spy and fake-timer ban (Template and Packages), `Math.random` in `scripts/` (`math-random`: it is no secret, id or unique name, so use `node:crypto`; only `scripts/retry-until.ts`, whose jitter is no secret, may use it), an awaited `setTimeout`, `delay` or `sleep` in a loop under `scripts/` (`sleep-in-loop`: poll with `retryUntil` from `scripts/retry-until.ts`), a file that re-exports with `export ... from` and is not an `index.ts` (`re-export`), JSON in a page's HTML (`html-json-escape`: `JSON.stringify` in `__html` or `innerHTML` leaves `</script>` raw, so use `sharedHtmlJsonEscape` from `@n8io/baseline-shared`), `request.url` under `src/ui` (`route-request-url`: it ends in `.data` after a click inside the app, so use `args.url`), and a URL built from a template literal or `+` (`url-native`: use `new URL(path, base)` and `URLSearchParams`, or `sharedUrlPathCreate` for a path with a query). `noRestrictedImports` overrides check the import rules A1 to A10, A19, A21, A22 and A24 (A8 bans every `@opentelemetry/*` import in non-test `src/`, an instrumentation too, so an OpenTelemetry instrumentation needs no plugin: ask first), and `noRestrictedGlobals` bans `fetch`, `setTimeout` and `setInterval` in a Use case (A26); the root `biome.json` also turns on `noConsole` (not in `scripts/` or `test/`), `noParameterAssign` and the naming rules. The overrides skip test files and cannot tell `import type` from a value import, so A2 allows the id and authn Packages by name, A21 allows `Inbox` and `Actor` by name, and A3 and A6 keep a walker check for the value import. Each rule has a sample in `lint-plugin-samples/` (same layout as `architecture-test-samples/`, run by `lint-plugins.test.ts`). A new plugin gets its sample and an `overrides` entry that scopes it by path; Grit cannot see comments, so a rule about a comment (A20, A27, A30) stays in `architecture-test-rules.ts`, as do the rules that read several files (A11 to A14, A23, A33, A36) and A37, which needs the callback of a `ports.<name>Transaction(...)` call (its AST walk reads only the ports the Use case names; a ports object aliased to another name is not followed).

**A23, one subject per file.** A file's name tells what it holds: every value export (function, const, class, enum, name in an `export { }` list) starts with the file's name in camelCase. A type or interface may sit beside the value it describes, a plural name (`errors.ts`) holds exports ending in its singular, `-types` is dropped from the name, and `utils`, `helpers`, `common`, `kit` and the like are never file names. An export that does not fit goes in its own file.
