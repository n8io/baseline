---
"@n8io/baseline-feature-flags-server": patch
---

A LaunchDarkly read with a context that has no kinds is sent as one anonymous user, so it reads the served value instead of its fallback and no longer flaps an outage warning.
