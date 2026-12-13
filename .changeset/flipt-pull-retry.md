---
"app": patch
---

The Flipt image pull in CI makes up to three 20 s attempts instead of one 60 s attempt: a pull that stalls on one blob (seen stalling about 57 s of a roughly 3 s pull) reconnects on the next attempt, and a registry that stays down still fails the job inside a minute.
