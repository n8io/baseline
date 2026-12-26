---
"app": minor
---

Sentry shows the source line of an error in the page (#1218): with a `BUILD_ENV` secret on the GitHub repository that holds `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` as `.env` lines, `image-publish.yml` uploads the page's source maps as it builds the image, and the image holds none. Without it the build is as before. The Dockerfile takes `BUILD_ENV` for any variable only a build step needs.
