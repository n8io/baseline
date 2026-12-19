---
"@n8io/baseline-analytics": patch
"@n8io/baseline-authn-server": patch
"@n8io/baseline-error-tracking": patch
"@n8io/baseline-feature-flags-server": patch
"@n8io/baseline-live": patch
"@n8io/baseline-postgres": patch
"@n8io/baseline-queue": patch
"@n8io/baseline-redis": patch
"@n8io/baseline-shutdown": patch
---

Every warn and error message now says what happened, then what the system does next ("Cache store failed; serving without the cache"), so a log line states its reason.
