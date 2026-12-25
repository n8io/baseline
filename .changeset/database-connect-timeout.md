---
"app": patch
---

`DATABASE_CONNECT_TIMEOUT_MS` sets how long a Postgres connection may take to open (default 3000, as before), for a Project whose Postgres is slow to answer under load. `databaseOpen` takes it as `connectTimeoutMs`.
