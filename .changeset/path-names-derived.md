---
"app": minor
---

Rule A17 takes any path parameter that names its subject and what it is (`:teamSlug`, `:lineNumber`), not only `<thing>Id`; a bare `:id` or `:slug` still fails. Rule A3's message and `docs/agents/api.md` show how a Use case returns a derived value such as `isOverdue` (#1214).
