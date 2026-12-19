---
"@n8io/baseline-queue": patch
"@n8io/baseline-live": patch
"@n8io/baseline-postgres": patch
"@n8io/baseline-feature-flags-server": patch
"@n8io/baseline-feature-flags": patch
"@n8io/baseline-feature-flags-browser": patch
"@n8io/baseline-analytics": patch
"@n8io/baseline-cli": patch
---

Log a failure that was swallowed (queue settle, worker stop and blocked-key check, live late subscribe, postgres pool end, LaunchDarkly provider close) through the Package's logger; every remaining ignored failure goes through `sharedPromiseIgnoreFailure`, which says why it is safe.
