---
"app": patch
---

Flipt's image comes from `ghcr.io/flipt-io/flipt` (same digest as `docker.flipt.io`) in `compose.yaml` and `deploy/flipt/kubernetes.yaml`, so pulls run over GitHub's network and the weekly digest bump reads GitHub's registry.
