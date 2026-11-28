---
"@n8io/baseline-feature-flags": major
---

The server, browser and React surfaces move out of this Package into their own Packages, so each one declares only the peers it imports. This Package keeps the declarations, the types, `featureFlagsFallbackCreate` and `/testing`, and now has no peer dependencies (it had eight optional ones). It drops its `@n8io/baseline-logger` dependency, and gains `/adapter`, the engines an adapter Package wraps.

Migration: install the surface Packages you use, then change each import and the names it brings. Every export starts with its new Package's name; the options, the return values and the behaviour do not change.

| Before (`@n8io/baseline-feature-flags/…`)                                             | After                                                                                    |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `/launchdarkly`: `featureFlagsLaunchDarklyCreate`                                     | `@n8io/baseline-feature-flags-server`: `featureFlagsServerLaunchDarklyCreate`            |
| `/launchdarkly`: `FeatureFlagsLaunchDarklyOptions`                                    | `@n8io/baseline-feature-flags-server`: `FeatureFlagsServerLaunchDarklyOptions`           |
| `/launchdarkly/client`: `featureFlagsLaunchDarklyClientCreate`                        | `@n8io/baseline-feature-flags-browser`: `featureFlagsBrowserLaunchDarklyCreate`          |
| `/launchdarkly/client`: `FeatureFlagsLaunchDarklyClientOptions`                       | `@n8io/baseline-feature-flags-browser`: `FeatureFlagsBrowserLaunchDarklyOptions`         |
| `/launchdarkly/origins`: `featureFlagsLaunchDarklyClientOrigins`                      | `@n8io/baseline-feature-flags-browser/origins`: `featureFlagsBrowserLaunchDarklyOrigins` |
| `/react`: `featureFlagsReactCreate`, `FeatureFlagsReact`, `FeatureFlagsProviderProps` | `@n8io/baseline-feature-flags-react`: the same names                                     |

```sh
pnpm add @n8io/baseline-feature-flags-server @n8io/baseline-feature-flags-browser @n8io/baseline-feature-flags-react
```

The vendor SDKs become required peers of the Package that imports them: `@launchdarkly/node-server-sdk`, `@launchdarkly/openfeature-node-server`, `@openfeature/server-sdk` and `@opentelemetry/api` for `-server`; `@launchdarkly/js-client-sdk`, `@openfeature/launchdarkly-client-provider` and `@openfeature/web-sdk` for `-browser`; `react` for `-react`. A Project that already installed them needs nothing more. The `feature_flag.evaluation` log records now carry the instrumentation scope `@n8io/baseline-feature-flags-server`; a query that filters on the old scope `@n8io/baseline-feature-flags` needs the new name.
