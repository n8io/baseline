---
"@n8io/baseline-logger": minor
"@n8io/baseline-error-tracking": minor
"app": minor
---

Error reports say which release, entry point and queue or Schedule failed, and name a thrown object by its class and code. The image build passes the commit as `APP_RELEASE`. If you build the image yourself, pass `--build-arg APP_RELEASE=<commit>`, and keep the `build-args` line in `image-publish.yml` and `deploy.yml`.
