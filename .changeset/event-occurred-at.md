---
"app": patch
---

`docs/agents/events.md` says to put the time something happened on the Event itself (#1217): a handler's own clock is late after a Worker outage, and the queue's time does not survive a redrive.
