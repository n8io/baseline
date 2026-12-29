---
"app": patch
---

The review recorder's command line is now `agentHookReviewRecordMain` in `scripts/agent-hook-review-record.ts`, and `pr-size` also takes `env.d.ts` and `clients/sdk/` under `apps/app/`, so baseline runs the Template's guard scripts instead of its own copies. The hooks and checks behave as before.
