---
"@n8io/baseline-feature-flags": patch
"@n8io/baseline-shared": patch
---

The test flag declarations of feature-flags and the breaker types of shared carry a doc comment that ships in the `.d.ts`. No behavior change; the `featureFlagsDefine` error message is built in one place and reads the same.
