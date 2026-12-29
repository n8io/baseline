---
"app": patch
---

The `/flags` route to Flipt is under the API's rate limit, so a signed-in Actor past it gets a 429 `RateLimited` instead of opening more snapshot requests and event streams.
