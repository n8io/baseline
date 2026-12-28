---
"app": minor
---

Update and delete answer 404 `FooNotFound`, as get does, to an Actor who may not read the foo; before, they answered 403 `FooForbidden`, which told a stranger that the id exists. An Actor who may read but not write still gets 403.

A Template upgrade does not change a Project's own contexts. In each one that hides unreadable records on get, have the update and delete Use cases return the not-found error when the record is missing or the Actor may not read it, before the write check.
