---
"app": major
---

The Server rate limits itself with `hono-rate-limiter`: 20 requests a minute per client IP on `/auth/*` and 300 per Actor (per IP when anonymous) on `/api/*`, then 429 `RateLimited` with `RateLimit`, `RateLimit-Policy` and `Retry-After` headers. The counts live in Redis when `CACHE_URL` is Redis, else in the process. Behind a proxy set the new `TRUSTED_PROXY_COUNT` to how many proxies sit in front of the Server, or every caller shares one limit, since `X-Forwarded-For` is never trusted on its own; `RATE_LIMIT_AUTH_PER_MINUTE` and `RATE_LIMIT_API_PER_MINUTE` tune the numbers, and `.env.test` raises them. A Live route passes `owner` (the Actor's id) to `liveStreamCreate`, which caps one Actor at 5 open streams per Server.
