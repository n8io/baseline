---
"app": minor
---

The `sast` job in `app-ci.yml` checks the pinned Semgrep rules out of the workflow's own commit with `actions/checkout`, in place of downloading `rules.sh` and running it.
