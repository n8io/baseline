---
"@n8io/baseline-telemetry": patch
---

The `/register` entry skips loading the SDK when every OTel exporter is `none`, since the SDK would export nothing. Child processes boot about 0.3 s faster.
