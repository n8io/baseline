---
"app": patch
---

fooGet no longer waits on the cache fill: the write starts at once, the cache tracks it (`fooCache.settled()`), and a slow or hung store cannot delay a response. A test reproduces a read that began before an update and fills after it, and the next get returns the new value.
