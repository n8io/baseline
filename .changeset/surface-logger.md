---
"@n8io/baseline-logger": major
---

Remove `loggerCreateFromConfig` and `LoggerConfig`: `loggerCreate({ level })` already takes the level and is the one way to make a logger.
