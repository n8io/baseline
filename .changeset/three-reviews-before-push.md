---
"app": patch
---

Agents run /simplify, /code-review and /security-review before a push. The push hook blocks a `git push` until /security-review ran on exactly HEAD and /simplify and /code-review ran on code within 50 changed lines of HEAD. `pnpm security-review-record` is now `pnpm review-record <skill>`.
