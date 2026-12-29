---
"app": patch
---

The format, push and review-record hooks each export their command line as `agentHook…Main(root)`, and `prSizeCount` takes the excluded paths as an optional second argument, so baseline runs the Template's guard scripts instead of its own copies. The hooks and checks behave as before.
