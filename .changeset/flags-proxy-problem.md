---
"app": patch
---

The flag proxy route answers with `application/problem+json` bodies (`NotFound`, `UpstreamRedirect`, `UpstreamUnavailable`) instead of empty 404 and 502, and logs a failed or redirected upstream call, with the error as `err`, instead of swallowing it.
