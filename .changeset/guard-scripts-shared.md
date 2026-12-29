---
"app": patch
---

The review recorder's command line is now `agentHookReviewRecordMain` in `scripts/agent-hook-review-record.ts`, and `prSizeCount` takes the excluded paths as an optional second argument, so baseline runs the Template's guard scripts instead of its own copies. The hooks and checks behave as before.
