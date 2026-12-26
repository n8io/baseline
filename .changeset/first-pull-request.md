---
"app": minor
---

An existing app can move onto the Template in one pull request: `api-check`, `glossary-check`, `pr-size` and `tests-weakened` skip it, because main is still the old app and there is nothing to compare with. They skip only while `.template.json` has never been on main, so it happens once per repo. `pnpm api-check` and `pnpm glossary-check` also skip, instead of failing, in a Project with no remote yet. The steps, with how to keep ids, links and data, are in baseline's `docs/agents/project-move.md` (#1212).
