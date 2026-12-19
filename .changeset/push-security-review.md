---
"app": minor
---

Agents must run /security-review before a push: a `PreToolUse` hook on Bash blocks `git push` until the skill has loaded on exactly the code in HEAD, and the hook that records the review points a missing `origin/HEAD` at `origin/main` so the skill no longer fails in cloud clones.
