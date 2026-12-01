---
"@n8io/baseline-authn": minor
---

Verify tokens against the last good JWKS when a refetch fails. After jose's 10-minute key cache expired, an IdP blip made every signed-in request a 500; now the last good keys serve for up to 24 hours, the IdP is retried every 30 s, and the fallback logs once per window. A cold cache or an unknown `kid` during the outage still fails as before. New optional `logger` option on `authnCreate` (without it the fallback is silent).
