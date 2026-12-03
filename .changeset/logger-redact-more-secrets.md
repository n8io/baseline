---
"@n8io/baseline-logger": patch
---

Redacts more secret field names (`secret`, `clientSecret`, `client_secret`, `api_key`, `x-api-key`, `dsn`, `connectionString`, `databaseUrl`) at the top level, one level down and in headers, as `[Redacted]`.
