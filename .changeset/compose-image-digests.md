---
"app": patch
---

`compose.yaml` pins `postgres` and `redis` by digest (`postgres:18@sha256:…`), the same images CI runs, and the weekly `service-images` job moves all of them together. Merge note: a Project that edited those two `image:` lines keeps its edit and resolves the upgrade conflict by taking the new digest.
