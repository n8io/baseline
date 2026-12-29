---
"app": minor
---

A Project whose tests pass but are too many for CI's budgets sets its own: `unit-minutes` (2 by default) and `integration-minutes` (4 by default), under `with:` in the `ci` job of `.github/workflows/ci.yml`, each up to 25. A Project that sets neither keeps the budgets it has. A piece's check still stops after 5 minutes, so a Project whose unit tests need longer lists the pieces it will never remove in `piecesKept`.
