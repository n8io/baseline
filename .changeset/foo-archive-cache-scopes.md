---
"app": patch
---

Fixed a stale cache read: `fooStaleArchive` archives foos but left their cached copies, so `fooGet` kept returning them with no archive date until the cache entry expired. It now clears each archived foo's entry after commit, as `fooUpdate` and `fooDelete` do (`archiveStale` returns the archived ids). The foo scope strings are defined once in `domain/foo.ts` (`fooScope`, `fooScopes`) and `index.ts` re-exports `fooScopes`. `docs/agents/authn.md` no longer says a Template predicate tests `actor.kind === "client"`.
