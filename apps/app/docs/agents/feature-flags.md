# Feature flags

Read when you add, read, test or remove a feature flag, or add a flag kind (`customer`, `worker`). The Packages are `@n8io/baseline-feature-flags` (declarations, types, fallback and `/testing`), `@n8io/baseline-feature-flags-server` (the server adapter, imported only in `src/feature-flags-open.ts`), `@n8io/baseline-feature-flags-browser` (the browser adapter, imported only in `src/feature-flags-browser-open.ts`, and `/origins` for the CSP in `src/feature-flags-open.ts`) and `@n8io/baseline-feature-flags-react` (the Provider and hook); their READMEs have the full API. Removing the piece is in [pieces.md](pieces.md#feature-flags).

## Rules

1. Import the `@n8io/baseline-feature-flags*` Packages only. Never import LaunchDarkly, OpenFeature or Flipt (lint A31).
2. Declare every flag in `src/flags.ts` with `featureFlagsDefine`, nowhere else (A32).
3. `key` is the flag service's key, written in `src/flags.ts` only (A33). Code reads a flag by its name: `get("exampleFlag")`.
4. `fallback` is the safe value when the service is down: off, closed, the old behaviour.
5. A string with a closed set takes `values`; an object takes `schema`. Never cast a flag's value (A34).
6. Server: `featureFlagsForActor({ actor, featureFlags: connections.featureFlags })` per request, then `await flags.get("x")`. Never keep a handle between requests or users.
7. Browser: `useFeatureFlag("x")` only; it is synchronous and re-renders when the flag changes.
8. A context is whole: a changed identity is `await contextSet(full context)`. Contexts replace, never merge.
9. Tests: `featureFlagsMemoryCreate` or `featureFlagsMemoryClientCreate` from `/testing`. Never mock the vendor.
10. Reads never throw and fall back to the declared value; the server logs `{ flag, key, reason }`, the browser logs nothing unless `onFallback` is passed. Do not wrap reads in try/catch.

## Add a flag

Add it to `flagDefs` in `src/flags.ts`, one tab deep as `name: { key: "...", fallback: ... }` (A33 reads the names from that shape), with a distinctive key. Create the flag with that key in the flag service (LaunchDarkly, or Flipt's namespace `FLIPT_NAMESPACE`): keys are the same in every environment.

## Add a kind (customer, worker)

1. Add it to `flagKinds` in `src/flags.ts`: `{ actor: "required", customer: "optional", worker: "optional" }`. Make required only a kind every context has. Widen the type annotation on `flagKinds` to match, or it does not compile.
2. Create a context kind of the same name in LaunchDarkly. Flipt needs nothing: a constraint names an attribute `<kind>.<attribute>`.
3. Pass it where it applies: `featureFlags.context({ actor: { id }, customer: { id: customerId } })`, or `featureFlags.context({ worker: { id: jobId } })` in a job. `featureFlagsForActor` builds an actor-only context; write a sibling for another shape.

## Choosing the vendor

`src/feature-flags-open.ts` is the one place the Server picks the flag service, from the variables in `.env.schema`: Flipt with `FLIPT_URL`, else LaunchDarkly with `LAUNCHDARKLY_SDK_KEY`, else every flag answers its fallback. The same file turns them into what the browser needs: `featureFlagsOpenSettingsGet`: `client` (the public settings the page carries), `origins` (the CSP's `connect-src`), `scriptSrc` and `proxy` (the Flipt route below: its `allowed` paths pin `FLIPT_NAMESPACE`, and its `headers` pin `FLIPT_ENVIRONMENT`). `src/feature-flags-browser-open.ts` is the browser's side, reading those settings. Nothing else in the Template names a vendor or reads a vendor's variable; moving off one edits those two files and `.env.schema`. Flipt itself, its tokens and the deploy are in [deploy.md](deploy.md#flipt-as-the-feature-flag-service).

## Browser and React

`src/ui/entry.client.tsx` awaits `featureFlagsBrowserStart({ page: document, tree })` (read the config script, open the client, wrap the app) before `hydrateRoot`, so the first client render has settled values. The client settings are public and optional (`LAUNCHDARKLY_CLIENT_SIDE_ID`, or Flipt's `FLIPT_URL`); without them, or without a signed-in Actor, no client is made and every flag reads its fallback. A Project that removes and restores the piece, or one created before it, adds the blocks by hand, each inside `// piece-start: feature-flags` and `// piece-end: feature-flags`: in `src/server.ts` the `featureFlags` entry of `browserClients` (`featureFlagsProxyRoutesGet(featureFlagsOpenSettingsGet({ env: ENV }))`), which holds the CSP sources (below), the `/flags` route and the page's settings, in `src/ui/entry.client.tsx` the `featureFlagsBrowserStart` call, in the `src/ui/root.tsx` loader `featureFlags: featureFlagsClientConfigGet({ actor, settings })`, and in the `Layout` head `<FeatureFlagsConfigScript />`. The browser cannot read the loader's data before it hydrates (React Router builds its state during hydration), so `FeatureFlagsConfigScript` renders the config as a JSON `<script id="feature-flags-config">` in the HTML and `featureFlagsBrowserStart` reads that element from `document` (`featureFlagsClientConfigRead`). `entry.client.tsx` never reads `window.__reactRouterContext` (A35).

## Content Security Policy

LaunchDarkly's browser client reaches LaunchDarkly itself, so the CSP's `connect-src` must allow its origins or the browser blocks every request and each flag reads its fallback. `src/server.ts` passes the `origins` of every entry in its `browserClients` to `httpSecureHeadersCreate({ connectSrc })`; for feature flags they are LaunchDarkly's origins when `LAUNCHDARKLY_CLIENT_SIDE_ID` is set, and nothing for Flipt, whose browser client reads `/flags` on the Server's own origin. Flipt's client compiles WebAssembly, so its entry's `scriptSrc` adds `'wasm-unsafe-eval'`; without it the browser blocks the client silently and every flag reads its fallback. A Project that gives the LaunchDarkly browser client `vendor` options (a relay, or the EU or federal endpoints) passes the same `vendor` to `featureFlagsBrowserLaunchDarklyOrigins({ vendor })` in `featureFlagsOpenSettingsGet`. `test/integration/feature-flags-config.test.ts` checks the policy the real server sends.

## Flipt's route

The browser's event stream cannot send an authorization header, so a Flipt that requires a token cannot be reached from the page. `src/feature-flags-proxy-routes.ts` mounts `/flags` on the Server: a signed-in Actor's GET under Flipt's `/client/v2/` (the stream) or `/internal/v1/evaluation/snapshot/` (the browser client's first snapshot) is forwarded to `FLIPT_URL` with `FLIPT_BROWSER_TOKEN` as its bearer token, the answer comes back as it arrives (the stream stays open and ends with the browser's), and any other path or method is a 404. The route is under the API's rate limit (per Actor, per IP while anonymous), shared with `/api`: each snapshot and each stream opened counts once, and past it the answer is a 429 `RateLimited`. `src/feature-flags-open.flipt.test.ts` runs it against the Flipt in `compose.yaml`.

## Telemetry

Each evaluation by a server adapter (LaunchDarkly or Flipt) is a `feature_flag.evaluation` log record (no span event, no context recorded); see [tracing.md](tracing.md). The browser client records none yet, and there is no evaluation counter.

## Tests

Build the flags with `featureFlagsMemoryCreate({ flags: flagDefs, values: { exampleFlag: true } })`; values are typed per flag. `featureFlagsMemoryClientCreate` is the browser one, with `valuesSet` to push a change.
