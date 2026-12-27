---
"app": minor
---

Add `.github/workflows/deploy.yml`: on a push to main it builds the image once, runs the migrate entry from that new image on the deploy host, and only when it succeeds rolls the Server and the Worker out to the same image. A platform's pre-deploy hook can run the previous image (Coolify's runs in the old container), so a release that needs a migration crashed at boot; this keeps migrations a separate step with no start timeout. It is off until a Project sets the `DEPLOY_HOST` variable, `DEPLOY_KNOWN_HOSTS` and the `DEPLOY_SSH_KEY` secret (`docs/agents/deploy.md`).
