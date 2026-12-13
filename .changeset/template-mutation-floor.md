---
"app": patch
---

The Template's context code (each context's Models, Use cases and Rules) has its own Stryker floor in `stryker.config.mjs`, run on the `unit-contexts` tests through `vitest.mutation.config.ts`; the floor starts at today's score and only goes up.
