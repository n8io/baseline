---
"app": patch
---

Drop the `Write(...)` deny rules from `.claude/settings.json`: Claude Code checks file paths only against `Read` and `Edit` rules, so they never matched. The `Edit(...)` rules already block the same paths.
