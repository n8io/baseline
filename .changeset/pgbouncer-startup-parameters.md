---
"app": patch
---

The PgBouncer settings in `docs/agents/deploy-kubernetes.md` now include `ignore_startup_parameters = statement_timeout,idle_in_transaction_session_timeout`: since the pool sends those two as startup parameters, a PgBouncer without it closes every connection and the Server fails its boot.
