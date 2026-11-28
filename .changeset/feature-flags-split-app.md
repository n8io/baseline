---
"app": patch
---

The feature-flags piece imports the split Packages: `@n8io/baseline-feature-flags-server` in `src/feature-flags-open.ts`, `@n8io/baseline-feature-flags-browser` in `src/ui/feature-flags-browser.tsx` and for the CSP in `src/server.ts`, and `@n8io/baseline-feature-flags-react` in `src/ui/feature-flags.ts`. `pnpm piece-remove feature-flags` removes all four Packages.
