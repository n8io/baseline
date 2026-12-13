---
"app": major
---

A pull request that changes a path in `guardrail-paths.json` (CI workflows, `.claude/`, hooks, guard scripts, lint rules, migrations, agent docs) fails the new `guardrail-approval / approval` check until the owner approves its head commit; other pull requests pass at once. The Template ships `.github/workflows/guardrail-approval.yml` and `guardrail-paths.json`, and a new Project's ruleset requires the check: add `guardrail-approval / approval` to an existing Project's ruleset (`pnpm -C <baseline> app-create --github-only` inside the Project does it).
