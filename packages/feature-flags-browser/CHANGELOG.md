# @n8io/baseline-feature-flags-browser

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

- a2ac148: The browser surface of the feature flags, split out of `@n8io/baseline-feature-flags` (was its `/launchdarkly/client` and `/launchdarkly/origins` subpaths): `featureFlagsBrowserLaunchDarklyCreate` (was `featureFlagsLaunchDarklyClientCreate`) and `/origins` with `featureFlagsBrowserLaunchDarklyOrigins` (was `featureFlagsLaunchDarklyClientOrigins`), with only the browser SDKs as peers.

### Patch Changes

- Updated dependencies [18c2f4c]
- Updated dependencies [a2ac148]
- Updated dependencies [6dca90d]
  - @n8io/baseline-shared@0.1.3
  - @n8io/baseline-feature-flags@3.0.0
