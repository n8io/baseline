---
"app": patch
---

A busy or small machine can slow every integration run: `INTEGRATION_MAX_WORKERS`, `INTEGRATION_TEST_TIMEOUT_MS` and `INTEGRATION_HOOK_TIMEOUT_MS` set the worker count and the test and hook timeouts of both integration projects. A flag reaches only the last vitest run of `pnpm test:integration`, and the project config overrode the hook timeout anyway.
