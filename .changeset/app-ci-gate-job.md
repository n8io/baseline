---
"app": major
---

`app-ci.yml` has a final `gate` job, reported as `ci / gate`, that needs every other job and fails when any failed, was cancelled or was skipped without reason, so a red job can no longer merge, required or not. A Project's ruleset now requires only `ci / gate`: before moving to this major, replace the required checks (`ci / check`, `unit`, `integration`, `browser`, `pieces`, `image`, `sast`) with `ci / gate` (`pnpm -C <baseline> app-create --github-only` inside the Project does it); a later job then joins the gate without a ruleset change.
