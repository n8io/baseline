---
"app": major
---

`infisical()` references now read the Infisical environment named by the new `INFISICAL_ENVIRONMENT` item, which defaults to `dev` instead of the hard-coded `prod`, so a dev or agent session never reads production secrets. To upgrade: run `pnpm template-upgrade`, then set `INFISICAL_ENVIRONMENT=prod` wherever the Project deploys (the image's environment, the Deployment's `app-env` Secret, the runner); a deploy that does not set it reads `dev` values.
