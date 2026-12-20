---
"app": patch
---

Unit tests that commit in temporary repositories no longer inherit the developer's global git config (`commit.gpgsign` made each test commit call gpg and time out under load). The unit Vitest projects set `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` through `unitEnv`. A Project that already has its own `unitEnv` keeps the two lines when it takes this Template release.
