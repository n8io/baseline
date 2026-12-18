---
"app": patch
---

`dependency-review` in `app-ci.yml` reviews only a public repository's pull requests: GitHub serves that API on a private repository only with paid Code Security, so there it failed with a 403 whatever the dependencies were. The job still runs and passes, and `audit` still checks advisories on every pull request.
