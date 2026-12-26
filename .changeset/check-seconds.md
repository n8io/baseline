---
"app": minor
---

A Project whose `pnpm check` is clean but too large for 30 s sets its own budget: `check-seconds`, under `with:` in the `ci` job of `.github/workflows/ci.yml` (#1291).
