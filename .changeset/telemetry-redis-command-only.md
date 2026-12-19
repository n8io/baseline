---
"@n8io/baseline-telemetry": patch
---

A Redis span now holds the command name and no key or argument. The rate limiter's key held the client's IP address, which a span must not carry.
