---
"app": patch
---

The preload skips the telemetry SDK when every OTel exporter is `none`, so the integration test children boot about 0.3 s faster. Declares `OTEL_LOGS_EXPORTER`, `OTEL_METRICS_EXPORTER` and `OTEL_TRACES_EXPORTER` in `.env.schema`.
