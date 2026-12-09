---
"@n8io/baseline-feature-flags": minor
"@n8io/baseline-feature-flags-server": minor
"@n8io/baseline-feature-flags-browser": minor
---

Add Flipt as a second flag vendor. `featureFlagsServerFliptCreate` (`@n8io/baseline-feature-flags-server/flipt`) and `featureFlagsBrowserFliptCreate` (`@n8io/baseline-feature-flags-browser/flipt`) run on `@flipt-io/flipt-client-js` in streaming mode, with `featureFlagsBrowserFliptOrigins` for the CSP. The `actor` kind's id is Flipt's entity id, other kinds flatten to `<kind>.<attribute>` strings, a context without that kind has the entity id `anonymous`, a number flag reads the attachment object's `value` or a numeric variant key, an object flag reads the attachment object, a flag's default variant is its value, and a start Flipt did not answer is retried. The shared read and context code lives in `@n8io/baseline-feature-flags/adapter`. Every vendor peer is now optional, so a Project installs only its vendor's. The server's `feature_flag.evaluation` record names its provider (`launchdarkly` or `flipt`), and the package descriptions no longer say LaunchDarkly only.
