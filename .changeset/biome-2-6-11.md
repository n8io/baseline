---
"app": patch
"@n8io/baseline-telemetry": patch
---

Biome 2.6.11 now joins a short multi-line union type onto one line; the Template's `scripts/retry-until.ts` and the generated SDK, and the telemetry router instrumentation, are formatted that way, so a Project can take the Biome patch bump. A Project gets this with `pnpm template-upgrade`.
