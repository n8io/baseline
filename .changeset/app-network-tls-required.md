---
"app": major
---

Production refuses a `CACHE_URL` that is not `rediss://` and a `DATABASE_URL` or `DATABASE_MIGRATE_URL` without `sslmode=require`, `verify-ca` or `verify-full`; set `NETWORK_TLS_REQUIRED=false` to allow plain connections on a private network.
