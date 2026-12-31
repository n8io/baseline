---
"@n8io/baseline-error-tracking": minor
"app": minor
---

A failed migrate now sends an Error report, and the page's Error reports name the release. To give the browser build the release, set `APP_RELEASE` when you build it (`APP_RELEASE=<commit> pnpm build`); the image build already does with `--build-arg APP_RELEASE=<commit>`.
