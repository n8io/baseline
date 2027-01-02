---
"app": patch
---

An image build with a Sentry token works again on glob 15, which the advisory override brings in: the error tracker's plugin no longer gets a `sourcemaps.ignore`, and `vite.config.ts` writes no source map for the server, so only the page's are uploaded.
