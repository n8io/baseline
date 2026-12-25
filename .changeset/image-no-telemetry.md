---
"app": patch
---

The production image sets `DO_NOT_TRACK=1`, so the Server, Worker and migrate entries send no usage events to ph.varlock.dev when they start. `deploy.md` says to run migrate from the new image, since a platform's pre-deploy hook can run the previous one.
