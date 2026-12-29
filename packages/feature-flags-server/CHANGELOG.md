# @n8io/baseline-feature-flags-server

## 2.0.5

### Patch Changes

- 33f8715: A LaunchDarkly read with a context that has no kinds is sent as one anonymous user, so it reads the served value instead of its fallback and no longer flaps an outage warning.
- Updated dependencies [8aa967e]
- Updated dependencies [0773ab7]
- Updated dependencies [6ddc72b]
- Updated dependencies [c7a9029]
- Updated dependencies [32db5c2]
- Updated dependencies [f76b921]
- Updated dependencies [4361267]
  - @n8io/baseline-shared@1.3.0
  - @n8io/baseline-feature-flags@4.0.4
  - @n8io/baseline-logger@6.1.0

## 2.0.4

### Patch Changes

- cf998c0: Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.

## 2.0.3

### Patch Changes

- 8b67c38: Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
- Updated dependencies [0f94c87]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
- Updated dependencies [8b67c38]
  - @n8io/baseline-shared@1.2.0
  - @n8io/baseline-logger@6.0.0
  - @n8io/baseline-feature-flags@4.0.3

## 2.0.2

### Patch Changes

- aebe4a0: Updates dependencies to their latest minor and patch releases.

## 2.0.1

### Patch Changes

- d0cea59: The README now shows how a read works in a diagram, with a LaunchDarkly, a Flipt and a test stand-in example.
- Updated dependencies [c0757b8]
- Updated dependencies [c0757b8]
- Updated dependencies [890a574]
  - @n8io/baseline-feature-flags@4.0.1
  - @n8io/baseline-logger@5.0.0

## 2.0.0

### Major Changes

- f85e8c2: Both vendors now have their own entry: `featureFlagsServerLaunchDarklyCreate` and `FeatureFlagsServerLaunchDarklyOptions` move from the root to `@n8io/baseline-feature-flags-server/launch-darkly`, beside `/flipt`. The package has no root entry any more.

### Patch Changes

- Updated dependencies [c0828bb]
- Updated dependencies [f85e8c2]
  - @n8io/baseline-shared@1.1.1
  - @n8io/baseline-feature-flags@4.0.0

## 1.1.0

### Minor Changes

- 565f3ed: Add Flipt as a second flag vendor. `featureFlagsServerFliptCreate` (`@n8io/baseline-feature-flags-server/flipt`) and `featureFlagsBrowserFliptCreate` (`@n8io/baseline-feature-flags-browser/flipt`) run on `@flipt-io/flipt-client-js` in streaming mode, with `featureFlagsBrowserFliptOrigins` for the CSP. The `actor` kind's id is Flipt's entity id, other kinds flatten to `<kind>.<attribute>` strings, a context without that kind has the entity id `anonymous`, a number flag reads the attachment object's `value` or a numeric variant key, an object flag reads the attachment object, a flag's default variant is its value, and a start Flipt did not answer is retried. The shared read and context code lives in `@n8io/baseline-feature-flags/adapter`. Every vendor peer is now optional, so a Project installs only its vendor's. The server's `feature_flag.evaluation` record names its provider (`launchdarkly` or `flipt`), and the package descriptions no longer say LaunchDarkly only.

### Patch Changes

- 7a77135: Document choosing between LaunchDarkly and Flipt, what Flipt does not do, the WebAssembly CSP source and a fresh Flipt's first start.
- Updated dependencies [565f3ed]
- Updated dependencies [7a77135]
  - @n8io/baseline-feature-flags@3.1.0

## 1.0.2

### Patch Changes

- Updated dependencies [881eaa6]
  - @n8io/baseline-shared@1.0.0
  - @n8io/baseline-feature-flags@3.0.2

## 1.0.1

### Patch Changes

- Updated dependencies [ad714ec]
  - @n8io/baseline-shared@0.2.0
  - @n8io/baseline-feature-flags@3.0.1

## 1.0.0

### Major Changes

- a2ac148: The server surface of the feature flags, split out of `@n8io/baseline-feature-flags` (was its `/launchdarkly` subpath): `featureFlagsServerLaunchDarklyCreate` (was `featureFlagsLaunchDarklyCreate`), with only the server SDKs as peers.

### Patch Changes

- Updated dependencies [18c2f4c]
- Updated dependencies [a2ac148]
- Updated dependencies [18c2f4c]
- Updated dependencies [6dca90d]
  - @n8io/baseline-shared@0.1.3
  - @n8io/baseline-feature-flags@3.0.0
  - @n8io/baseline-logger@4.2.0
