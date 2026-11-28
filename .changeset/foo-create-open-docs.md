---
"app": patch
---

`src/contexts/foo/CONTEXT.md` says why creating a Foo needs no scope (it changes nobody else's data) while creating a Bar needs `foo:update` or ownership (it changes an existing Foo). `src/server.ts` calls `sharedKeepAlive` from `@n8io/baseline-shared` instead of the deprecated `httpServerKeepAlive`; a Project adds `@n8io/baseline-shared` to its dependencies and swaps the import on upgrade.
