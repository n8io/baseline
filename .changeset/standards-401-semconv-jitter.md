---
"@n8io/baseline-http": minor
"@n8io/baseline-authn-server": patch
"@n8io/baseline-redis": patch
"@n8io/baseline-feature-flags": patch
"@n8io/baseline-sdk": patch
"@n8io/baseline-error-tracking": patch
"app": minor
---

Replace home-grown shapes with open standards. Every 401 now carries a `WWW-Authenticate` challenge (RFC 9110 15.5.2), `Bearer error="invalid_token"` for a bad bearer token (RFC 6750). Logs use OpenTelemetry names (`http.route`, `http.response.status_code`), enforced by the new `log-field-semconv` lint rule. Redis reconnects wait a full-jitter exponential delay. The feature-flags domain name is a UUID, and the SDK builds its request URL with the URL API.
