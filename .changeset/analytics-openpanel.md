---
"@n8io/baseline-analytics": minor
---

Add `analyticsOpenpanelCreate({ clientId, clientSecret?, now?, vendor? })`, a runtime-neutral (Node and browser) adapter for OpenPanel behind the same `Analytics` port. It sends one `fetch` per event with at most 4 requests open, a breaker and a throttled drop warning. With `clientSecret` it runs in server mode; without one, in browser mode (client ID only, `keepalive`). `vendor.apiUrl` points it at a self-hosted OpenPanel.
