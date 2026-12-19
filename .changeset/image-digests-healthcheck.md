---
"app": minor
---

Every deploy image is pinned by digest (otel-lgtm joins the weekly bump), and the app image has a `HEALTHCHECK` on `/livez`; compose services run with `init: true`.
