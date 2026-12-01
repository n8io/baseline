---
"@n8io/baseline-live": minor
---

Skip Redis sends after 5 failures in a row for 5 s, then let one probe through, so a hung Redis no longer adds a 1 s wait to every change. `liveHubRedisCreate` takes an optional `now` clock. A skipped send is counted and warned like any other failed send.
