---
"app": minor
---

The Kubernetes manifest now meets the restricted pod security profile: every pod runs with a read-only root filesystem (an `emptyDir` on `/tmp`), the `RuntimeDefault` seccomp profile, resource requests and limits and no service account token, and a `NetworkPolicy` denies all traffic except the Server and health ports in and DNS, Postgres, Redis and HTTPS out. `compose.yaml` binds every published port to `127.0.0.1`, and `.dockerignore` leaves `.env.development` and `.env.test` out of the build context. To upgrade a Project: copy `deploy/kubernetes.yaml`, `compose.yaml` and `.dockerignore` from the Template, and narrow the `NetworkPolicy` egress to your services.
