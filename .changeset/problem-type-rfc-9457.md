---
"@n8io/baseline-http": major
"@n8io/baseline-live": major
"app": major
---

Every problem body now carries RFC 9457's `type`, a URI reference: `about:blank` when the code only restates the status, otherwise `/problems/<kebab-code>`. `code` stays as an extension member. `HttpProblem` and its OpenAPI schema require `type`; the live stream's 429 and the rate limiters answer the same body, and the rate limiter returns the problem instead of throwing.
